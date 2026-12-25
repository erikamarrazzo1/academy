import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Kysely, PostgresDialect } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../database/migrate.ts';
import { createEnrollmentsModule } from '../../src/contexts/enrollments/index.ts';
import type {
  CourseId,
  EnrollmentId,
  EnrollmentsService,
  LessonId,
} from '../../src/contexts/enrollments/types.ts';
import { createDatabasePool, type DatabasePool } from '../../src/shared/database.ts';
import { createEventDelivery, saveEvents } from '../../src/shared/events.ts';
import type { EventSubscription, Result, UserId } from '../../src/shared/types.ts';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) {
    throw new Error(`Expected a success, got ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

const newLearner = () => randomUUID() as UserId;
const newLessons = (count: number) => Array.from({ length: count }, () => randomUUID() as LessonId);

describe('enrollments', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: DatabasePool;
  let enrollments: EnrollmentsService;
  let subscriptions: EventSubscription[];

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    await migrate(postgres.getConnectionUri());
    pool = createDatabasePool(postgres.getConnectionUri());
    ({ service: enrollments, subscriptions } = createEnrollmentsModule({ pool }));
  });

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  const deliver = async (extra: EventSubscription[] = []) => {
    const errors: unknown[] = [];
    await createEventDelivery({
      pool,
      schemas: ['catalog'],
      subscriptions: [...subscriptions, ...extra],
      onError: (error) => errors.push(error),
    }).deliverPending();
    return errors;
  };

  /** Writes to the outbox of the catalog what publishing a course would write. */
  async function publish({
    id = randomUUID() as CourseId,
    version = 1,
    lessons = newLessons(1),
    prerequisites = [] as CourseId[],
  } = {}) {
    const event = {
      type: 'CoursePublished',
      occurredAt: new Date(),
      courseId: id,
      version,
      title: 'Course',
      modules: lessons.map((lessonId) => ({ id: randomUUID(), lessonIds: [lessonId] })),
      prerequisites,
      exam: { passingScore: 70, maxAttempts: 3 },
    };
    await saveEvents(new Kysely({ dialect: new PostgresDialect({ pool }) }), 'catalog', [event]);
    return { id, lessons };
  }

  const redeliverEverything = async () => {
    await pool.query('update catalog.outbox set published_at = null');
    return deliver();
  };

  const completions = async (learnerId: UserId) => {
    const { rows } = await pool.query(
      `select payload from enrollments.outbox
       where type = 'CourseCompleted' and payload ->> 'learnerId' = $1`,
      [learnerId],
    );
    return rows.map((row) => row.payload);
  };

  it('accepts enrollments once the published course has been received', async () => {
    const learner = newLearner();
    const { id } = await publish();
    expect(await enrollments.enroll(learner, id)).toMatchObject({
      error: { type: 'CourseNotFound' },
    });

    await deliver();
    const enrollment = unwrap(await enrollments.enroll(learner, id));
    expect(unwrap(await enrollments.getEnrollment(learner, enrollment.id))).toEqual(enrollment);
    expect(await enrollments.getEnrollment(newLearner(), enrollment.id)).toMatchObject({
      error: { type: 'EnrollmentNotFound' },
    });
  });

  it('requires the prerequisites and unlocks the course when they are completed', async () => {
    const learner = newLearner();
    const basics = await publish();
    const advanced = await publish({ prerequisites: [basics.id] });
    await deliver();

    expect(await enrollments.enroll(learner, advanced.id)).toMatchObject({
      error: { type: 'PrerequisitesNotCompleted', missing: [basics.id] },
    });
    const { id } = unwrap(await enrollments.enroll(learner, basics.id));
    unwrap(await enrollments.completeLesson(learner, id, basics.lessons[0] as LessonId));
    expect((await enrollments.enroll(learner, advanced.id)).ok).toBe(true);
  });

  it('saves progress in order and announces the completion once', async () => {
    const learner = newLearner();
    const course = await publish({ lessons: newLessons(2) });
    const [first, last] = course.lessons as [LessonId, LessonId];
    await deliver();
    const { id } = unwrap(await enrollments.enroll(learner, course.id));

    expect(await enrollments.completeLesson(learner, id, last)).toMatchObject({
      error: { type: 'ModuleLocked' },
    });
    unwrap(await enrollments.completeLesson(learner, id, first));
    unwrap(await enrollments.completeLesson(learner, id, first));
    expect(await completions(learner)).toEqual([]);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => enrollments.completeLesson(learner, id, last)),
    );
    expect(results.every((result) => result.ok)).toBe(true);
    expect(await completions(learner)).toEqual([
      { learnerId: learner, courseId: course.id, courseVersion: 1 },
    ]);
  });

  it('allows one enrollment per version, even when asked concurrently', async () => {
    const learner = newLearner();
    const { id, lessons } = await publish();
    await deliver();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => enrollments.enroll(learner, id)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({
      error: { type: 'AlreadyEnrolled' },
    });

    await publish({ id, version: 2 });
    await deliver();
    expect(unwrap(await enrollments.enroll(learner, id)).courseVersion).toBe(2);

    const [first] = results.flatMap((result) => (result.ok ? [result.value.id] : []));
    const kept = await enrollments.getEnrollment(learner, first as EnrollmentId);
    expect(unwrap(kept)).toMatchObject({ courseVersion: 1, modules: [{ lessonIds: lessons }] });
  });

  it('ignores events delivered twice or out of order', async () => {
    const id = randomUUID() as CourseId;
    await publish({ id, version: 2 });
    await publish({ id, version: 1 });
    expect(await deliver()).toEqual([]);
    expect(await redeliverEverything()).toEqual([]);

    expect(unwrap(await enrollments.enroll(newLearner(), id)).courseVersion).toBe(2);
    const { rows } = await pool.query(
      'select version from enrollments.published_courses where course_id = $1 order by version',
      [id],
    );
    expect(rows).toEqual([{ version: 1 }, { version: 2 }]);
  });

  it('delivers again an event whose handler failed, without blocking the others', async () => {
    const broken = await publish();
    const healthy = await publish();
    const failure = new Error('handler down');
    const failing: EventSubscription = {
      type: 'CoursePublished',
      handle: async ({ payload }) => {
        if ((payload as { courseId: string }).courseId === broken.id) {
          throw failure;
        }
      },
    };
    expect(await deliver([failing])).toEqual([failure]);

    const pending = async () => {
      const { rows } = await pool.query(
        `select payload ->> 'courseId' as id from catalog.outbox where published_at is null`,
      );
      return rows.map((row) => row.id);
    };
    expect(await pending()).toEqual([broken.id]);
    expect((await enrollments.enroll(newLearner(), healthy.id)).ok).toBe(true);

    expect(await deliver()).toEqual([]);
    expect(await pending()).toEqual([]);
  });
});
