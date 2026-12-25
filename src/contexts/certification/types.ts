import type { Brand, Result, UserId } from '../../shared/types.ts';

export type CourseId = Brand<string, 'CourseId'>;
export type VerificationCode = Brand<string, 'VerificationCode'>;

export interface Exam {
  readonly passingScore: number;
  readonly maxAttempts: number;
}

/** What this context needs to know about a published course version. */
export interface PublishedCourse {
  readonly id: CourseId;
  readonly version: number;
  readonly title: string;
  readonly exam: Exam;
}

export interface ExamAttempt {
  readonly number: number;
  readonly score: number;
  readonly passed: boolean;
  readonly takenAt: Date;
}

/** Copies the course title, so that it stays valid whatever happens to the course. */
export interface Certificate {
  readonly verificationCode: VerificationCode;
  readonly learnerId: UserId;
  readonly courseId: CourseId;
  readonly courseVersion: number;
  readonly courseTitle: string;
  readonly issuedAt: Date;
}

export interface CertificationState {
  readonly learnerId: UserId;
  readonly course: PublishedCourse;
  readonly courseCompletedAt: Date | null;
  readonly attempts: readonly ExamAttempt[];
  readonly certificate: Certificate | null;
}

export type TakeExamError =
  | { type: 'InvalidScore' }
  | { type: 'CourseNotCompleted' }
  | { type: 'ExamAlreadyPassed' }
  | { type: 'NoAttemptsLeft'; maxAttempts: number };

export type CourseNotFound = { type: 'CourseNotFound' };

export type CertificateNotFound = { type: 'CertificateNotFound' };

export type CertificationError = TakeExamError | CourseNotFound | CertificateNotFound;

export interface CertificationKey {
  learnerId: UserId;
  courseId: CourseId;
  courseVersion: number;
}

export interface CertificationTransaction {
  markEventProcessed(eventId: string): Promise<boolean>;
  savePublishedCourse(course: PublishedCourse): Promise<void>;
  saveCourseCompletion(key: CertificationKey, completedAt: Date): Promise<void>;
  /** Returns null if the course version is unknown. */
  findCertificationForUpdate(key: CertificationKey): Promise<CertificationState | null>;
  saveAttempt(
    key: CertificationKey,
    attempt: ExamAttempt,
    certificate: Certificate | null,
  ): Promise<void>;
}

export interface CertificationRepo {
  findCertification(key: CertificationKey): Promise<CertificationState | null>;
  findCertificate(code: VerificationCode): Promise<Certificate | null>;
  transaction<T>(work: (tx: CertificationTransaction) => Promise<T>): Promise<T>;
}

export interface CertificationService {
  recordPublishedCourse(eventId: string, course: PublishedCourse): Promise<void>;
  recordCourseCompletion(eventId: string, key: CertificationKey, completedAt: Date): Promise<void>;
  takeExam(
    key: CertificationKey,
    score: number,
  ): Promise<Result<CertificationState, TakeExamError | CourseNotFound>>;
  getCertification(key: CertificationKey): Promise<Result<CertificationState, CourseNotFound>>;
  verifyCertificate(code: VerificationCode): Promise<Result<Certificate, CertificateNotFound>>;
}
