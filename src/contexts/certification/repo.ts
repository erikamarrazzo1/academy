import { Kysely, PostgresDialect, type Selectable, type Transaction } from 'kysely';
import type { DatabasePool } from '../../shared/database.ts';
import { markEventProcessed } from '../../shared/events.ts';
import type { UserId } from '../../shared/types.ts';
import type {
  Certificate,
  CertificationKey,
  CertificationRepo,
  CertificationState,
  CertificationTransaction,
  CourseId,
  VerificationCode,
} from './types.ts';

const schema = 'certification';

interface KeyColumns {
  learner_id: UserId;
  course_id: CourseId;
  course_version: number;
}

interface CertificationDatabase {
  published_courses: {
    course_id: CourseId;
    author_id: UserId;
    version: number;
    title: string;
    passing_score: number;
    max_attempts: number;
  };
  course_completions: KeyColumns & { completed_at: Date };
  exam_attempts: KeyColumns & { number: number; score: number; passed: boolean; taken_at: Date };
  certificates: KeyColumns & {
    verification_code: VerificationCode;
    course_title: string;
    issued_at: Date;
  };
}

export function createCertificationRepo(pool: DatabasePool): CertificationRepo {
  const db = new Kysely<CertificationDatabase>({
    dialect: new PostgresDialect({ pool }),
  }).withSchema(schema);
  return {
    findCertification: (key) =>
      db
        .transaction()
        .setIsolationLevel('repeatable read')
        .execute((trx) => findCertification(trx, key, { lock: false })),

    async findCertificate(code) {
      const row = await db
        .selectFrom('certificates')
        .selectAll()
        .where('verification_code', '=', code)
        .executeTakeFirst();
      return row ? toCertificate(row) : null;
    },

    transaction: (work) => db.transaction().execute((trx) => work(createTransaction(trx))),
  };
}

function createTransaction(trx: Transaction<CertificationDatabase>): CertificationTransaction {
  return {
    markEventProcessed: (eventId) => markEventProcessed(trx, schema, eventId),

    async savePublishedCourse({ id, authorId, version, title, exam }) {
      await trx
        .insertInto('published_courses')
        .values({
          course_id: id,
          author_id: authorId,
          version,
          title,
          passing_score: exam.passingScore,
          max_attempts: exam.maxAttempts,
        })
        .onConflict((conflict) => conflict.columns(['course_id', 'version']).doNothing())
        .execute();
    },

    async saveCourseCompletion(key, completedAt) {
      await trx
        .insertInto('course_completions')
        .values({ ...toColumns(key), completed_at: completedAt })
        .onConflict((conflict) =>
          conflict.columns(['learner_id', 'course_id', 'course_version']).doNothing(),
        )
        .execute();
    },

    findCertificationForUpdate: (key) => findCertification(trx, key, { lock: true }),

    async saveAttempt(key, { number, score, passed, takenAt }, certificate) {
      await trx
        .insertInto('exam_attempts')
        .values({ ...toColumns(key), number, score, passed, taken_at: takenAt })
        .execute();
      if (certificate) {
        await trx
          .insertInto('certificates')
          .values({
            ...toColumns(key),
            verification_code: certificate.verificationCode,
            course_title: certificate.courseTitle,
            issued_at: certificate.issuedAt,
          })
          .execute();
      }
    },
  };
}

async function findCertification(
  trx: Transaction<CertificationDatabase>,
  key: CertificationKey,
  { lock }: { lock: boolean },
): Promise<CertificationState | null> {
  const course = await trx
    .selectFrom('published_courses')
    .selectAll()
    .where('course_id', '=', key.courseId)
    .where('version', '=', key.courseVersion)
    .executeTakeFirst();
  if (!course) {
    return null;
  }

  // Without a completion there is nothing to lock, but no attempt is accepted either.
  const completion = await trx
    .selectFrom('course_completions')
    .select('completed_at')
    .where((eb) => eb.and(toColumns(key)))
    .$if(lock, (query) => query.forUpdate())
    .executeTakeFirst();
  const attempts = await trx
    .selectFrom('exam_attempts')
    .select(['number', 'score', 'passed', 'taken_at'])
    .where((eb) => eb.and(toColumns(key)))
    .orderBy('number')
    .execute();
  const certificate = await trx
    .selectFrom('certificates')
    .selectAll()
    .where((eb) => eb.and(toColumns(key)))
    .executeTakeFirst();

  return {
    learnerId: key.learnerId,
    course: {
      id: course.course_id,
      authorId: course.author_id,
      version: course.version,
      title: course.title,
      exam: { passingScore: course.passing_score, maxAttempts: course.max_attempts },
    },
    courseCompletedAt: completion?.completed_at ?? null,
    attempts: attempts.map(({ taken_at, ...attempt }) => ({ ...attempt, takenAt: taken_at })),
    certificate: certificate ? toCertificate(certificate) : null,
  };
}

function toColumns({ learnerId, courseId, courseVersion }: CertificationKey): KeyColumns {
  return { learner_id: learnerId, course_id: courseId, course_version: courseVersion };
}

function toCertificate(row: Selectable<CertificationDatabase['certificates']>): Certificate {
  return {
    verificationCode: row.verification_code,
    learnerId: row.learner_id,
    courseId: row.course_id,
    courseVersion: row.course_version,
    courseTitle: row.course_title,
    issuedAt: row.issued_at,
  };
}
