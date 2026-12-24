import type { Brand, Result, UserId } from '../../shared/types.ts';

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
  readonly publishedAt: Date | null;
  readonly content: CourseContent;
}

export interface CourseState {
  readonly id: CourseId;
  readonly authorId: UserId;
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

export type NotCourseAuthor = { readonly type: 'NotCourseAuthor' };

export type PublishError =
  | NotCourseAuthor
  | { readonly type: 'NoDraftToPublish' }
  | { readonly type: 'IncompleteCourse'; readonly missing: readonly MissingPart[] };

export type CourseNotFound = { readonly type: 'CourseNotFound' };

export type UnknownPrerequisites = {
  readonly type: 'UnknownPrerequisites';
  readonly ids: readonly CourseId[];
};

export type CreateCourseError =
  InvalidContent | InvalidExamDefinition | UnknownPrerequisites | PrerequisiteCycle;

export type EditCourseError = CreateCourseError | CourseNotFound | NotCourseAuthor;

export type PublishCourseError = PublishError | CourseNotFound;

export type CatalogError = EditCourseError | PublishCourseError;

/** Modules and lessons without an id are new; the others keep the identity they already have. */
export interface CourseInput {
  readonly title: string;
  readonly modules?: readonly {
    readonly id?: ModuleId | undefined;
    readonly title: string;
    readonly lessons?:
      | readonly { readonly id?: LessonId | undefined; readonly title: string }[]
      | undefined;
  }[];
  readonly prerequisites?: readonly CourseId[];
  readonly exam?: { readonly passingScore: number; readonly maxAttempts: number } | null;
}

export interface CatalogTransaction {
  /** Prerequisites of every course. No other transaction can change them until this one ends. */
  lockPrerequisites(): Promise<ReadonlyMap<CourseId, readonly CourseId[]>>;
  findCourseForUpdate(id: CourseId): Promise<CourseState | null>;
  save(course: CourseState, events: readonly CoursePublished[]): Promise<void>;
}

export interface CatalogRepo {
  findCourse(id: CourseId): Promise<CourseState | null>;
  transaction<T>(work: (tx: CatalogTransaction) => Promise<T>): Promise<T>;
}

export interface CatalogService {
  getCourse(viewerId: UserId | null, id: CourseId): Promise<Result<CourseState, CourseNotFound>>;
  createCourse(
    authorId: UserId,
    input: CourseInput,
  ): Promise<Result<CourseState, CreateCourseError>>;
  editCourse(
    editorId: UserId,
    id: CourseId,
    input: CourseInput,
  ): Promise<Result<CourseState, EditCourseError>>;
  publishCourse(editorId: UserId, id: CourseId): Promise<Result<CourseState, PublishCourseError>>;
}
