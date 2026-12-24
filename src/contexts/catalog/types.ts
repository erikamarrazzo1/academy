import type { Brand } from '../../shared/types.ts';

export type CourseId = Brand<string, 'CourseId'>;
export type ModuleId = Brand<string, 'ModuleId'>;
export type LessonId = Brand<string, 'LessonId'>;

export type ExamDefinition = Brand<
  { readonly passingScore: number; readonly maxAttempts: number },
  'ExamDefinition'
>;

export interface Lesson {
  readonly id: LessonId;
  readonly title: string;
}

export interface CourseModule {
  readonly id: ModuleId;
  readonly title: string;
  readonly lessons: readonly Lesson[];
}

export interface CourseContentInput {
  readonly title: string;
  readonly modules?: readonly CourseModule[];
  readonly prerequisites?: readonly CourseId[];
  readonly exam?: ExamDefinition | null;
}

export type CourseContent = Brand<Required<CourseContentInput>, 'CourseContent'>;

export interface CourseVersion {
  readonly number: number;
  readonly content: CourseContent;
}

export interface CourseState {
  readonly id: CourseId;
  readonly published: CourseVersion | null;
  readonly draft: CourseVersion | null;
}

export interface CoursePublished {
  readonly type: 'CoursePublished';
  readonly occurredAt: Date;
  readonly courseId: CourseId;
  readonly version: number;
  readonly title: string;
  readonly modules: readonly { readonly id: ModuleId; readonly lessonIds: readonly LessonId[] }[];
  readonly prerequisites: readonly CourseId[];
  readonly exam: { readonly passingScore: number; readonly maxAttempts: number };
}

export type InvalidExamDefinition = {
  readonly type: 'InvalidExamDefinition';
  readonly field: 'passingScore' | 'maxAttempts';
};

export type InvalidContent =
  | { readonly type: 'BlankTitle'; readonly of: 'course' | ModuleId | LessonId }
  | { readonly type: 'DuplicateId'; readonly id: ModuleId | LessonId };

export type PrerequisiteCycle = {
  readonly type: 'PrerequisiteCycle';
  readonly path: readonly CourseId[];
};

export type MissingPart =
  | { readonly part: 'modules' }
  | { readonly part: 'lessons'; readonly moduleId: ModuleId }
  | { readonly part: 'exam' };

export type PublishError =
  | { readonly type: 'NoDraftToPublish' }
  | { readonly type: 'IncompleteCourse'; readonly missing: readonly MissingPart[] };
