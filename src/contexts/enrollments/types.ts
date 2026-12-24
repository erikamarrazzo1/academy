import type { Brand, UserId } from '../../shared/types.ts';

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
