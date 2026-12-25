import type { Brand, UserId } from '../../shared/types.ts';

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
