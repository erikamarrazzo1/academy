import type { Brand, Result, UserId } from '../../shared/types.ts';

export type EnrollmentId = Brand<string, 'EnrollmentId'>;
export type CourseId = Brand<string, 'CourseId'>;
export type ModuleId = Brand<string, 'ModuleId'>;
export type LessonId = Brand<string, 'LessonId'>;

export interface ModuleOutline {
  readonly id: ModuleId;
  readonly lessonIds: readonly LessonId[];
}

/** What this context needs to know about a published course version. */
export interface PublishedCourse {
  readonly id: CourseId;
  readonly version: number;
  readonly modules: readonly ModuleOutline[];
  readonly prerequisites: readonly CourseId[];
}

export interface EnrollmentState {
  readonly id: EnrollmentId;
  readonly learnerId: UserId;
  readonly courseId: CourseId;
  readonly courseVersion: number;
  readonly modules: readonly ModuleOutline[];
  readonly completedLessons: readonly LessonId[];
  readonly completedAt: Date | null;
}

export interface CourseCompleted {
  readonly type: 'CourseCompleted';
  readonly occurredAt: Date;
  readonly learnerId: UserId;
  readonly courseId: CourseId;
  readonly courseVersion: number;
}

export type PrerequisitesNotCompleted = {
  readonly type: 'PrerequisitesNotCompleted';
  readonly missing: readonly CourseId[];
};

export type CompleteLessonError =
  | { readonly type: 'LessonNotFound' }
  | { readonly type: 'ModuleLocked'; readonly blockedBy: ModuleId };

export type EnrollError =
  | { readonly type: 'CourseNotFound' }
  | { readonly type: 'AlreadyEnrolled' }
  | PrerequisitesNotCompleted;

export type EnrollmentNotFound = { readonly type: 'EnrollmentNotFound' };

export type EnrollmentsError = EnrollError | EnrollmentNotFound | CompleteLessonError;

export interface EnrollmentsTransaction {
  markEventProcessed(eventId: string): Promise<boolean>;
  savePublishedCourse(course: PublishedCourse): Promise<void>;
  findLatestCourse(id: CourseId): Promise<PublishedCourse | null>;
  findCompletedCourses(learnerId: UserId): Promise<ReadonlySet<CourseId>>;
  /** Returns false if the learner is already enrolled in this course version. */
  insertEnrollment(enrollment: EnrollmentState): Promise<boolean>;
  findEnrollmentForUpdate(learnerId: UserId, id: EnrollmentId): Promise<EnrollmentState | null>;
  saveProgress(enrollment: EnrollmentState, events: readonly CourseCompleted[]): Promise<void>;
}

export interface EnrollmentsRepo {
  findEnrollment(learnerId: UserId, id: EnrollmentId): Promise<EnrollmentState | null>;
  transaction<T>(work: (tx: EnrollmentsTransaction) => Promise<T>): Promise<T>;
}

export interface EnrollmentsService {
  recordPublishedCourse(eventId: string, course: PublishedCourse): Promise<void>;
  /** Enrolls in the latest published version of the course. */
  enroll(learnerId: UserId, courseId: CourseId): Promise<Result<EnrollmentState, EnrollError>>;
  getEnrollment(
    learnerId: UserId,
    id: EnrollmentId,
  ): Promise<Result<EnrollmentState, EnrollmentNotFound>>;
  completeLesson(
    learnerId: UserId,
    id: EnrollmentId,
    lessonId: LessonId,
  ): Promise<Result<EnrollmentState, EnrollmentNotFound | CompleteLessonError>>;
}
