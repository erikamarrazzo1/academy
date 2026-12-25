import { err, ok, type Result, type UserId } from '../../shared/types.ts';
import type {
  Certificate,
  CertificationState,
  ExamAttempt,
  PublishedCourse,
  TakeExamError,
  VerificationCode,
} from './types.ts';

/** The path of one learner to the certificate of one course version. */
export class Certification {
  readonly learnerId: UserId;
  readonly course: PublishedCourse;
  readonly #attempts: ExamAttempt[];
  #courseCompletedAt: Date | null;
  #certificate: Certificate | null;

  private constructor(state: CertificationState) {
    this.learnerId = state.learnerId;
    this.course = state.course;
    this.#attempts = [...state.attempts];
    this.#courseCompletedAt = state.courseCompletedAt;
    this.#certificate = state.certificate;
  }

  static create(learnerId: UserId, course: PublishedCourse): Certification {
    return new Certification({
      learnerId,
      course,
      courseCompletedAt: null,
      attempts: [],
      certificate: null,
    });
  }

  static restore(state: CertificationState): Certification {
    return new Certification(state);
  }

  get state(): CertificationState {
    return {
      learnerId: this.learnerId,
      course: this.course,
      courseCompletedAt: this.#courseCompletedAt,
      attempts: [...this.#attempts],
      certificate: this.#certificate,
    };
  }

  completeCourse(completedAt: Date): void {
    this.#courseCompletedAt ??= completedAt;
  }

  /** Issues the certificate, with the given code, if the exam is passed. */
  takeExam(
    score: number,
    verificationCode: VerificationCode,
    now: Date,
  ): Result<ExamAttempt, TakeExamError> {
    const { passingScore, maxAttempts } = this.course.exam;
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      return err({ type: 'InvalidScore' });
    }
    if (!this.#courseCompletedAt) {
      return err({ type: 'CourseNotCompleted' });
    }
    if (this.#certificate) {
      return err({ type: 'ExamAlreadyPassed' });
    }
    if (this.#attempts.length >= maxAttempts) {
      return err({ type: 'NoAttemptsLeft', maxAttempts });
    }

    const attempt: ExamAttempt = {
      number: this.#attempts.length + 1,
      score,
      passed: score >= passingScore,
      takenAt: now,
    };
    this.#attempts.push(attempt);
    if (attempt.passed) {
      this.#certificate = Object.freeze({
        verificationCode,
        learnerId: this.learnerId,
        courseId: this.course.id,
        courseVersion: this.course.version,
        courseTitle: this.course.title,
        issuedAt: now,
      });
    }
    return ok(attempt);
  }
}
