import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Kysely, PostgresDialect } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../database/migrate.ts';
import { createCertificationModule } from '../../src/contexts/certification/index.ts';
import type {
  CertificationKey,
  CertificationService,
  CourseId,
  VerificationCode,
} from '../../src/contexts/certification/types.ts';
import { createDatabasePool, type DatabasePool } from '../../src/shared/database.ts';
import { createEventDelivery, saveEvents } from '../../src/shared/events.ts';
import type { EventSubscription, UserId } from '../../src/shared/types.ts';

const completedAt = new Date('2026-01-01T10:00:00Z');

const authorId = randomUUID() as UserId;

const newKey = (): CertificationKey => ({
  learnerId: randomUUID() as UserId,
  courseId: randomUUID() as CourseId,
  courseVersion: 1,
});

describe('certification', () => {
  let postgres: StartedPostgreSqlContainer;
  let pool: DatabasePool;
  let certification: CertificationService;
  let subscriptions: EventSubscription[];

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    await migrate(postgres.getConnectionUri());
    pool = createDatabasePool(postgres.getConnectionUri());
    ({ service: certification, subscriptions } = createCertificationModule({ pool }));
  });

  afterAll(async () => {
    await pool?.end();
    await postgres?.stop();
  });

  async function deliver() {
    const errors: unknown[] = [];
    await createEventDelivery({
      pool,
      schemas: ['catalog', 'enrollments'],
      subscriptions,
      onError: (error) => errors.push(error),
    }).deliverPending();
    expect(errors).toEqual([]);
  }

  async function raise(schema: string, event: { type: string; occurredAt: Date }) {
    await saveEvents(new Kysely({ dialect: new PostgresDialect({ pool }) }), schema, [event]);
    await deliver();
  }

  const publish = ({ courseId, courseVersion }: CertificationKey, title = 'Course') =>
    raise('catalog', {
      type: 'CoursePublished',
      occurredAt: new Date(),
      ...{ courseId, authorId, version: courseVersion, title, modules: [], prerequisites: [] },
      ...{ exam: { passingScore: 70, maxAttempts: 3 } },
    });

  const complete = (key: CertificationKey, occurredAt = completedAt) =>
    raise('enrollments', { type: 'CourseCompleted', occurredAt, ...key });

  async function redeliverEverything() {
    await pool.query('update catalog.outbox set published_at = null');
    await pool.query('update enrollments.outbox set published_at = null');
    await deliver();
  }

  it('issues a certificate that anyone can verify by its code', async () => {
    const key = newKey();
    await publish(key, 'Domain-Driven Design');
    await complete(key);

    expect(await certification.takeExam(key, 69, authorId)).toMatchObject({
      value: { attempts: [{ number: 1, passed: false }], certificate: null },
    });
    const passed = await certification.takeExam(key, 70, authorId);
    expect(passed).toMatchObject({
      value: {
        courseCompletedAt: completedAt,
        attempts: [{ number: 1 }, { number: 2, score: 70, passed: true }],
        certificate: { ...key, courseTitle: 'Domain-Driven Design' },
      },
    });
    expect(await certification.getCertification(key)).toEqual(passed);

    const certificate = passed.ok ? passed.value.certificate : null;
    const code = certificate?.verificationCode as VerificationCode;
    expect(await certification.verifyCertificate(code)).toEqual({ ok: true, value: certificate });
    expect(await certification.verifyCertificate(randomUUID() as VerificationCode)).toEqual({
      ok: false,
      error: { type: 'CertificateNotFound' },
    });
  });

  it('refuses the exam until that version of the course is completed', async () => {
    const key = newKey();
    const second = { ...key, courseVersion: 2 };
    expect(await certification.takeExam(key, 100, authorId)).toMatchObject({
      error: { type: 'CourseNotFound' },
    });

    await publish(key);
    await publish(second);
    await complete(key);
    expect(await certification.takeExam(second, 100, authorId)).toMatchObject({
      error: { type: 'CourseNotCompleted' },
    });
    expect((await certification.takeExam(key, 100, authorId)).ok).toBe(true);
  });

  it('accepts the completion before the publication', async () => {
    const key = newKey();
    await complete(key);
    expect(await certification.takeExam(key, 100, authorId)).toMatchObject({
      error: { type: 'CourseNotFound' },
    });

    await publish(key);
    expect(await certification.takeExam(key, 100, authorId)).toMatchObject({
      value: { certificate: key },
    });
  });

  it('changes nothing when events are delivered again', async () => {
    const key = newKey();
    await publish(key);
    await complete(key);
    const passed = await certification.takeExam(key, 100, authorId);

    await redeliverEverything();
    await publish(key, 'Another title');
    await complete(key, new Date());

    expect(await certification.getCertification(key)).toEqual(passed);
    expect(await certification.takeExam(key, 100, authorId)).toMatchObject({
      error: { type: 'ExamAlreadyPassed' },
    });
  });

  it('issues one certificate when the exam is passed several times at once', async () => {
    const key = newKey();
    await publish(key);
    await complete(key);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => certification.takeExam(key, 100, authorId)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual(
      Array(4).fill({ ok: false, error: { type: 'ExamAlreadyPassed' } }),
    );
  });

  it('counts simultaneous attempts against the limit', async () => {
    const key = newKey();
    await publish(key);
    await complete(key);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => certification.takeExam(key, 0, authorId)),
    );
    expect(results.filter((result) => result.ok)).toHaveLength(3);
    expect(results.filter((result) => !result.ok)).toEqual(
      Array(2).fill({ ok: false, error: { type: 'NoAttemptsLeft', maxAttempts: 3 } }),
    );
  });

  it('is protected by the database against a second certificate', async () => {
    const key = newKey();
    await publish(key);
    await complete(key);
    await certification.takeExam(key, 100, authorId);

    const insert = `insert into certification.certificates values ($1, $2, $3, 1, 'Course', now())`;
    await expect(
      pool.query(insert, [randomUUID(), key.learnerId, key.courseId]),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      pool.query(insert, [randomUUID(), randomUUID(), key.courseId]),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
