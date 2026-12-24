import { randomUUID } from 'node:crypto';
import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely';
import type { DatabasePool } from '../../shared/database.ts';
import type { UserId } from '../../shared/types.ts';
import type {
  CatalogRepo,
  CatalogTransaction,
  CourseContent,
  CourseId,
  CourseState,
  CourseVersion,
} from './types.ts';

interface CatalogDatabase {
  courses: { id: CourseId; author_id: UserId };
  course_versions: {
    course_id: CourseId;
    number: number;
    content: Omit<CourseContent, 'prerequisites'>;
    published_at: Date | null;
  };
  course_prerequisites: { course_id: CourseId; version: number; prerequisite_id: CourseId };
  outbox: { event_id: string; type: string; payload: object; occurred_at: Date };
}

export function createCatalogRepo(pool: DatabasePool): CatalogRepo {
  const db = new Kysely<CatalogDatabase>({ dialect: new PostgresDialect({ pool }) }).withSchema(
    'catalog',
  );
  return {
    findCourse: (id) =>
      db
        .transaction()
        .setIsolationLevel('repeatable read')
        .execute((trx) => findCourse(trx, id, { lock: false })),
    transaction: (work) => db.transaction().execute((trx) => work(createTransaction(trx))),
  };
}

function createTransaction(trx: Transaction<CatalogDatabase>): CatalogTransaction {
  return {
    async lockPrerequisites() {
      await sql`select pg_advisory_xact_lock(hashtext('catalog.prerequisites'))`.execute(trx);

      // Versions from the latest published one onwards: that one and the draft, if any.
      const rows = await trx
        .selectFrom('courses')
        .leftJoin('course_prerequisites', (join) =>
          join.onRef('course_prerequisites.course_id', '=', 'courses.id').on((eb) =>
            eb(
              'course_prerequisites.version',
              '>=',
              eb.fn.coalesce(
                eb
                  .selectFrom('course_versions')
                  .whereRef('course_versions.course_id', '=', 'courses.id')
                  .where('course_versions.published_at', 'is not', null)
                  .select((e) => e.fn.max('course_versions.number').as('latest')),
                sql<number>`0`,
              ),
            ),
          ),
        )
        .select(['courses.id', 'course_prerequisites.prerequisite_id'])
        .execute();

      const prerequisites = new Map<CourseId, CourseId[]>();
      for (const { id, prerequisite_id } of rows) {
        const required = prerequisites.get(id) ?? [];
        if (prerequisite_id) {
          required.push(prerequisite_id);
        }
        prerequisites.set(id, required);
      }
      return prerequisites;
    },

    findCourseForUpdate: (id) => findCourse(trx, id, { lock: true }),

    async save(course, events) {
      await trx
        .insertInto('courses')
        .values({ id: course.id, author_id: course.authorId })
        .onConflict((conflict) => conflict.column('id').doNothing())
        .execute();

      for (const version of [course.published, course.draft]) {
        if (version) {
          await saveVersion(trx, course.id, version);
        }
      }

      for (const { type, occurredAt, ...payload } of events) {
        await trx
          .insertInto('outbox')
          .values({ event_id: randomUUID(), type, payload, occurred_at: occurredAt })
          .execute();
      }
    },
  };
}

async function findCourse(
  trx: Transaction<CatalogDatabase>,
  id: CourseId,
  { lock }: { readonly lock: boolean },
): Promise<CourseState | null> {
  const course = await trx
    .selectFrom('courses')
    .selectAll()
    .where('id', '=', id)
    .$if(lock, (query) => query.forUpdate())
    .executeTakeFirst();
  if (!course) {
    return null;
  }

  const versions = await trx
    .selectFrom('course_versions')
    .selectAll()
    .where('course_id', '=', id)
    .orderBy('number', 'desc')
    .limit(2)
    .execute();
  const prerequisites = await trx
    .selectFrom('course_prerequisites')
    .selectAll()
    .where('course_id', '=', id)
    .execute();

  const toVersion = (row: (typeof versions)[number] | undefined): CourseVersion | null =>
    row
      ? {
          number: row.number,
          publishedAt: row.published_at,
          content: {
            ...row.content,
            prerequisites: prerequisites
              .filter(({ version }) => version === row.number)
              .map(({ prerequisite_id }) => prerequisite_id),
          } as CourseContent,
        }
      : null;

  return {
    id: course.id,
    authorId: course.author_id,
    published: toVersion(versions.find((row) => row.published_at !== null)),
    draft: toVersion(versions.find((row) => row.published_at === null)),
  };
}

async function saveVersion(
  trx: Transaction<CatalogDatabase>,
  courseId: CourseId,
  { number, publishedAt, content: { prerequisites, ...content } }: CourseVersion,
): Promise<void> {
  const saved = await trx
    .insertInto('course_versions')
    .values({ course_id: courseId, number, content, published_at: publishedAt })
    .onConflict((conflict) =>
      conflict
        .columns(['course_id', 'number'])
        .doUpdateSet({ content, published_at: publishedAt })
        .where('course_versions.published_at', 'is', null),
    )
    .returning('number')
    .executeTakeFirst();
  if (!saved) {
    return; // Already published, therefore immutable.
  }

  await trx
    .deleteFrom('course_prerequisites')
    .where('course_id', '=', courseId)
    .where('version', '=', number)
    .execute();
  if (prerequisites.length > 0) {
    await trx
      .insertInto('course_prerequisites')
      .values(
        prerequisites.map((prerequisite_id) => ({
          course_id: courseId,
          version: number,
          prerequisite_id,
        })),
      )
      .execute();
  }
}
