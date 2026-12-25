import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../database/migrate.ts';
import { createCatalogModule } from '../../src/contexts/catalog/index.ts';
import type { CatalogService, CourseId, CourseInput } from '../../src/contexts/catalog/types.ts';
import { createDatabasePool, type DatabasePool } from '../../src/shared/database.ts';
import type { Result, UserId } from '../../src/shared/types.ts';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) {
    throw new Error(`Expected a success, got ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

const author = randomUUID() as UserId;

const courseInput = (overrides: Partial<CourseInput> = {}): CourseInput => ({
  title: 'Domain-Driven Design',
  modules: [{ title: 'Strategic design', lessons: [{ title: 'Bounded contexts' }] }],
  exam: { passingScore: 70, maxAttempts: 3 },
  ...overrides,
});

describe('catalog', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: DatabasePool;
  let catalog: CatalogService;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    await migrate(postgres.getConnectionUri());
    pool = createDatabasePool(postgres.getConnectionUri());
    catalog = createCatalogModule({ pool }).service;
  });

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  const create = async (overrides?: Partial<CourseInput>) =>
    unwrap(await catalog.createCourse(author, courseInput(overrides)));

  const publishedEvents = async (id: CourseId) => {
    const { rows } = await pool.query(
      `select payload from catalog.outbox
       where type = 'CoursePublished' and payload ->> 'courseId' = $1 order by position`,
      [id],
    );
    return rows.map((row) => row.payload);
  };

  it('publishes a course and records the event in the outbox', async () => {
    const required = await create();
    const { id, draft } = await create({ prerequisites: [required.id] });
    expect(await publishedEvents(id)).toEqual([]);

    const course = unwrap(await catalog.publishCourse(author, id));

    expect(course).toMatchObject({
      draft: null,
      published: { number: 1, content: draft?.content },
    });
    const module = draft?.content.modules[0];
    expect(await publishedEvents(id)).toEqual([
      {
        courseId: id,
        authorId: author,
        version: 1,
        title: 'Domain-Driven Design',
        modules: [{ id: module?.id, lessonIds: [module?.lessons[0]?.id] }],
        prerequisites: [required.id],
        exam: { passingScore: 70, maxAttempts: 3 },
      },
    ]);
  });

  it('keeps the published version untouched when the course is edited', async () => {
    const required = await create();
    const { id } = await create({ prerequisites: [required.id] });
    const { published } = unwrap(await catalog.publishCourse(author, id));

    await catalog.editCourse(author, id, courseInput({ title: 'Second edition' }));
    const edited = unwrap(
      await catalog.editCourse(author, id, courseInput({ title: 'Third thoughts' })),
    );

    expect(edited.published).toEqual(published);
    expect(edited.draft).toMatchObject({ number: 2, content: { title: 'Third thoughts' } });

    unwrap(await catalog.publishCourse(author, id));
    const { rows } = await pool.query(
      `select number, content ->> 'title' as title from catalog.course_versions
       where course_id = $1 order by number`,
      [id],
    );
    expect(rows).toEqual([
      { number: 1, title: 'Domain-Driven Design' },
      { number: 2, title: 'Third thoughts' },
    ]);
  });

  it('saves nothing when a use case is rejected', async () => {
    const { id } = await create({ exam: null });
    const stranger = randomUUID() as UserId;
    const missing = randomUUID() as CourseId;

    expect(await catalog.publishCourse(author, id)).toMatchObject({
      error: { type: 'IncompleteCourse', missing: [{ part: 'exam' }] },
    });
    expect(await catalog.editCourse(stranger, id, courseInput())).toMatchObject({
      error: { type: 'NotCourseAuthor' },
    });
    expect(
      await catalog.editCourse(author, id, courseInput({ prerequisites: [missing] })),
    ).toMatchObject({ error: { type: 'UnknownPrerequisites', ids: [missing] } });
    expect(await catalog.publishCourse(author, missing)).toMatchObject({
      error: { type: 'CourseNotFound' },
    });

    expect(await publishedEvents(id)).toEqual([]);
    const { rows } = await pool.query(
      `select number, published_at, content -> 'exam' as exam
       from catalog.course_versions where course_id = $1`,
      [id],
    );
    expect(rows).toEqual([{ number: 1, published_at: null, exam: null }]);
  });

  it('rejects a cycle through a prerequisite that is still published', async () => {
    const a = await create();
    const b = await create({ prerequisites: [a.id] });
    unwrap(await catalog.publishCourse(author, b.id));
    unwrap(await catalog.editCourse(author, b.id, courseInput()));

    const requireB = () => catalog.editCourse(author, a.id, courseInput({ prerequisites: [b.id] }));
    expect(await requireB()).toMatchObject({
      error: { type: 'PrerequisiteCycle', path: [a.id, b.id, a.id] },
    });

    unwrap(await catalog.publishCourse(author, b.id));
    expect((await requireB()).ok).toBe(true);
  });

  it('never lets concurrent edits close a cycle', async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const [a, b] = await Promise.all([create(), create()]);
      const results = await Promise.all([
        catalog.editCourse(author, a.id, courseInput({ prerequisites: [b.id] })),
        catalog.editCourse(author, b.id, courseInput({ prerequisites: [a.id] })),
      ]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
    }
  });

  it('publishes a version once even when asked concurrently', async () => {
    const { id } = await create();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => catalog.publishCourse(author, id)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await publishedEvents(id)).toHaveLength(1);
  });
});
