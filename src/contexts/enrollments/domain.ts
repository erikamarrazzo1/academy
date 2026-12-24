import { err, ok, type Result, type UserId } from '../../shared/types.ts';
import type {
  CompleteLessonError,
  CourseCompleted,
  CourseId,
  EnrollmentId,
  EnrollmentState,
  LessonId,
  ModuleId,
  ModuleOutline,
  PrerequisitesNotCompleted,
  PublishedCourse,
} from './types.ts';

export class Enrollment {
  readonly id: EnrollmentId;
  readonly learnerId: UserId;
  readonly courseId: CourseId;
  readonly courseVersion: number;
  readonly modules: readonly ModuleOutline[];
  readonly #completedLessons: Set<LessonId>;
  #completedAt: Date | null;
  #events: CourseCompleted[] = [];

  private constructor(state: EnrollmentState) {
    this.id = state.id;
    this.learnerId = state.learnerId;
    this.courseId = state.courseId;
    this.courseVersion = state.courseVersion;
    this.modules = state.modules;
    this.#completedLessons = new Set(state.completedLessons);
    this.#completedAt = state.completedAt;
  }

  static create(
    id: EnrollmentId,
    learnerId: UserId,
    course: PublishedCourse,
    completedCourses: ReadonlySet<CourseId>,
  ): Result<Enrollment, PrerequisitesNotCompleted> {
    const missing = course.prerequisites.filter((courseId) => !completedCourses.has(courseId));
    if (missing.length > 0) {
      return err({ type: 'PrerequisitesNotCompleted', missing });
    }
    return ok(
      new Enrollment({
        id,
        learnerId,
        courseId: course.id,
        courseVersion: course.version,
        modules: course.modules,
        completedLessons: [],
        completedAt: null,
      }),
    );
  }

  static restore(state: EnrollmentState): Enrollment {
    return new Enrollment(state);
  }

  get state(): EnrollmentState {
    return {
      id: this.id,
      learnerId: this.learnerId,
      courseId: this.courseId,
      courseVersion: this.courseVersion,
      modules: this.modules,
      completedLessons: [...this.#completedLessons],
      completedAt: this.#completedAt,
    };
  }

  get completedModules(): readonly ModuleId[] {
    return this.modules.filter((module) => this.#isCompleted(module)).map(({ id }) => id);
  }

  completeLesson(lessonId: LessonId, now: Date): Result<void, CompleteLessonError> {
    const position = this.modules.findIndex(({ lessonIds }) => lessonIds.includes(lessonId));
    if (position === -1) {
      return err({ type: 'LessonNotFound' });
    }
    if (this.#completedLessons.has(lessonId)) {
      return ok(undefined);
    }
    const blocking = this.modules.slice(0, position).find((module) => !this.#isCompleted(module));
    if (blocking) {
      return err({ type: 'ModuleLocked', blockedBy: blocking.id });
    }

    this.#completedLessons.add(lessonId);
    if (this.modules.every((module) => this.#isCompleted(module))) {
      this.#completedAt = now;
      this.#events.push({
        type: 'CourseCompleted',
        occurredAt: now,
        learnerId: this.learnerId,
        courseId: this.courseId,
        courseVersion: this.courseVersion,
      });
    }
    return ok(undefined);
  }

  pullEvents(): readonly CourseCompleted[] {
    const events = this.#events;
    this.#events = [];
    return events;
  }

  #isCompleted({ lessonIds }: ModuleOutline): boolean {
    return lessonIds.every((id) => this.#completedLessons.has(id));
  }
}
