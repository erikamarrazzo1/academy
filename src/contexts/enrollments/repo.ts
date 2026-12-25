import { type ColumnType, Kysely, PostgresDialect, type Transaction } from 'kysely';
import type { DatabasePool } from '../../shared/database.ts';
import { markEventProcessed, saveEvents } from '../../shared/events.ts';
import type { UserId } from '../../shared/types.ts';
import type {
  CourseId,
  EnrollmentId,
  EnrollmentState,
  EnrollmentsRepo,
  EnrollmentsTransaction,
  LessonId,
  ModuleOutline,
} from './types.ts';

const schema = 'enrollments';

interface EnrollmentsDatabase {
  published_courses: {
    course_id: CourseId;
    version: number;
    modules: ColumnType<readonly ModuleOutline[], string>;
    prerequisites: ColumnType<readonly CourseId[], string>;
  };
  enrollments: {
    id: EnrollmentId;
    learner_id: UserId;
    course_id: CourseId;
    course_version: number;
    completed_at: Date | null;
  };
  completed_lessons: { enrollment_id: EnrollmentId; lesson_id: LessonId };
}

export function createEnrollmentsRepo(pool: DatabasePool): EnrollmentsRepo {
  const db = new Kysely<EnrollmentsDatabase>({
    dialect: new PostgresDialect({ pool }),
  }).withSchema(schema);
  return {
    findEnrollment: (learnerId, id) =>
      db
        .transaction()
        .setIsolationLevel('repeatable read')
        .execute((trx) => findEnrollment(trx, learnerId, id, { lock: false })),
    transaction: (work) => db.transaction().execute((trx) => work(createTransaction(trx))),
  };
}

function createTransaction(trx: Transaction<EnrollmentsDatabase>): EnrollmentsTransaction {
  return {
    markEventProcessed: (eventId) => markEventProcessed(trx, schema, eventId),

    async savePublishedCourse({ id, version, modules, prerequisites }) {
      await trx
        .insertInto('published_courses')
        .values({
          course_id: id,
          version,
          modules: JSON.stringify(modules),
          prerequisites: JSON.stringify(prerequisites),
        })
        .onConflict((conflict) => conflict.columns(['course_id', 'version']).doNothing())
        .execute();
    },

    async findLatestCourse(id) {
      const row = await trx
        .selectFrom('published_courses')
        .selectAll()
        .where('course_id', '=', id)
        .orderBy('version', 'desc')
        .limit(1)
        .executeTakeFirst();
      return row
        ? { id, version: row.version, modules: row.modules, prerequisites: row.prerequisites }
        : null;
    },

    async findCompletedCourses(learnerId) {
      const rows = await trx
        .selectFrom('enrollments')
        .select('course_id')
        .where('learner_id', '=', learnerId)
        .where('completed_at', 'is not', null)
        .execute();
      return new Set(rows.map((row) => row.course_id));
    },

    async insertEnrollment({ id, learnerId, courseId, courseVersion }) {
      const inserted = await trx
        .insertInto('enrollments')
        .values({
          id,
          learner_id: learnerId,
          course_id: courseId,
          course_version: courseVersion,
          completed_at: null,
        })
        .onConflict((conflict) =>
          conflict.columns(['learner_id', 'course_id', 'course_version']).doNothing(),
        )
        .returning('id')
        .executeTakeFirst();
      return inserted !== undefined;
    },

    findEnrollmentForUpdate: (learnerId, id) => findEnrollment(trx, learnerId, id, { lock: true }),

    async saveProgress({ id, completedLessons, completedAt }, events) {
      if (completedLessons.length > 0) {
        await trx
          .insertInto('completed_lessons')
          .values(completedLessons.map((lesson_id) => ({ enrollment_id: id, lesson_id })))
          .onConflict((conflict) => conflict.doNothing())
          .execute();
      }
      await trx
        .updateTable('enrollments')
        .set({ completed_at: completedAt })
        .where('id', '=', id)
        .execute();
      await saveEvents(trx, schema, events);
    },
  };
}

async function findEnrollment(
  trx: Transaction<EnrollmentsDatabase>,
  learnerId: UserId,
  id: EnrollmentId,
  { lock }: { readonly lock: boolean },
): Promise<EnrollmentState | null> {
  const row = await trx
    .selectFrom('enrollments')
    .innerJoin('published_courses', (join) =>
      join
        .onRef('published_courses.course_id', '=', 'enrollments.course_id')
        .onRef('published_courses.version', '=', 'enrollments.course_version'),
    )
    .selectAll('enrollments')
    .select('published_courses.modules')
    .where('enrollments.id', '=', id)
    .where('enrollments.learner_id', '=', learnerId)
    .$if(lock, (query) => query.forUpdate('enrollments'))
    .executeTakeFirst();
  if (!row) {
    return null;
  }

  const lessons = await trx
    .selectFrom('completed_lessons')
    .select('lesson_id')
    .where('enrollment_id', '=', id)
    .execute();
  return {
    id,
    learnerId,
    courseId: row.course_id,
    courseVersion: row.course_version,
    modules: row.modules,
    completedLessons: lessons.map((lesson) => lesson.lesson_id),
    completedAt: row.completed_at,
  };
}
