import { err, ok, type Result, type UserId } from '../../shared/types.ts';
import type {
  CourseContent,
  CourseContentInput,
  CourseId,
  CoursePublished,
  CourseState,
  CourseVersion,
  ExamDefinition,
  InvalidContent,
  InvalidExamDefinition,
  MissingPart,
  NotCourseAuthor,
  PrerequisiteCycle,
  PublishError,
} from './types.ts';

export function createExamDefinition(input: {
  readonly passingScore: number;
  readonly maxAttempts: number;
}): Result<ExamDefinition, InvalidExamDefinition> {
  const { passingScore, maxAttempts } = input;
  if (!Number.isInteger(passingScore) || passingScore < 1 || passingScore > 100) {
    return err({ type: 'InvalidExamDefinition', field: 'passingScore' });
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    return err({ type: 'InvalidExamDefinition', field: 'maxAttempts' });
  }
  return ok(Object.freeze({ passingScore, maxAttempts }) as ExamDefinition);
}

export function createCourseContent({
  title,
  modules = [],
  prerequisites = [],
  exam = null,
}: CourseContentInput): Result<CourseContent, InvalidContent> {
  if (title.trim() === '') {
    return err({ type: 'BlankTitle', of: 'course' });
  }
  const seen = new Set<string>();
  for (const part of [...modules, ...modules.flatMap((module) => module.lessons)]) {
    if (part.title.trim() === '') {
      return err({ type: 'BlankTitle', of: part.id });
    }
    if (seen.has(part.id)) {
      return err({ type: 'DuplicateId', id: part.id });
    }
    seen.add(part.id);
  }

  const content = {
    title: title.trim(),
    modules: Object.freeze(
      modules.map((module) =>
        Object.freeze({
          id: module.id,
          title: module.title.trim(),
          lessons: Object.freeze(
            module.lessons.map((lesson) =>
              Object.freeze({ id: lesson.id, title: lesson.title.trim() }),
            ),
          ),
        }),
      ),
    ),
    prerequisites: Object.freeze([...new Set(prerequisites)]),
    exam,
  };
  return ok(Object.freeze(content) as CourseContent);
}

function missingParts({ modules, exam }: CourseContent): readonly MissingPart[] {
  const missing: MissingPart[] = [];
  if (modules.length === 0) {
    missing.push({ part: 'modules' });
  }
  for (const module of modules) {
    if (module.lessons.length === 0) {
      missing.push({ part: 'lessons', moduleId: module.id });
    }
  }
  if (exam === null) {
    missing.push({ part: 'exam' });
  }
  return missing;
}

export class PrerequisiteGraph {
  readonly #prerequisites: ReadonlyMap<CourseId, readonly CourseId[]>;

  constructor(prerequisites: ReadonlyMap<CourseId, readonly CourseId[]>) {
    this.#prerequisites = prerequisites;
  }

  /** The cycle that would appear if `course` required `prerequisites`, or null if there is none. */
  findCycle(course: CourseId, prerequisites: readonly CourseId[]): readonly CourseId[] | null {
    const requiredBy = new Map<CourseId, CourseId>();
    const toVisit: CourseId[] = [];

    const visit = (from: CourseId, targets: readonly CourseId[]) => {
      for (const target of targets) {
        if (!requiredBy.has(target)) {
          requiredBy.set(target, from);
          toVisit.push(target);
        }
      }
    };

    visit(course, prerequisites);
    for (let current = toVisit.pop(); current !== undefined; current = toVisit.pop()) {
      if (current === course) {
        return this.#pathBackTo(course, requiredBy);
      }
      visit(current, this.#prerequisites.get(current) ?? []);
    }
    return null;
  }

  #pathBackTo(course: CourseId, requiredBy: ReadonlyMap<CourseId, CourseId>): CourseId[] {
    const path = [course];
    let step = requiredBy.get(course);
    while (step !== undefined && step !== course) {
      path.unshift(step);
      step = requiredBy.get(step);
    }
    return [course, ...path];
  }
}

export class Course {
  readonly id: CourseId;
  readonly authorId: UserId;
  #published: CourseVersion | null;
  #draft: CourseVersion | null;
  #events: CoursePublished[] = [];

  private constructor(state: CourseState) {
    this.id = state.id;
    this.authorId = state.authorId;
    this.#published = state.published;
    this.#draft = state.draft;
  }

  static create(
    id: CourseId,
    authorId: UserId,
    content: CourseContent,
    graph: PrerequisiteGraph,
  ): Result<Course, PrerequisiteCycle> {
    const course = new Course({ id, authorId, published: null, draft: null });
    const edited = course.#replaceDraft(content, graph);
    return edited.ok ? ok(course) : edited;
  }

  static restore(state: CourseState): Course {
    return new Course(state);
  }

  /** Latest published version. Earlier ones are history and play no part in any decision. */
  get published(): CourseVersion | null {
    return this.#published;
  }

  get draft(): CourseVersion | null {
    return this.#draft;
  }

  /**
   * Includes the published prerequisites even when the draft drops them: they still bind
   * learners until the draft is published, so ignoring them could let a live cycle through.
   */
  get prerequisites(): readonly CourseId[] {
    return [
      ...new Set([
        ...(this.#published?.content.prerequisites ?? []),
        ...(this.#draft?.content.prerequisites ?? []),
      ]),
    ];
  }

  get state(): CourseState {
    return {
      id: this.id,
      authorId: this.authorId,
      published: this.#published,
      draft: this.#draft,
    };
  }

  /** What `viewerId` may see: drafts are private to the author. */
  visibleTo(viewerId: UserId | null): CourseState | null {
    if (viewerId === this.authorId) {
      return this.state;
    }
    return this.#published ? { ...this.state, draft: null } : null;
  }

  edit(
    editorId: UserId,
    content: CourseContent,
    graph: PrerequisiteGraph,
  ): Result<void, NotCourseAuthor | PrerequisiteCycle> {
    if (editorId !== this.authorId) {
      return err({ type: 'NotCourseAuthor' });
    }
    return this.#replaceDraft(content, graph);
  }

  #replaceDraft(content: CourseContent, graph: PrerequisiteGraph): Result<void, PrerequisiteCycle> {
    const cycle = graph.findCycle(this.id, content.prerequisites);
    if (cycle) {
      return err({ type: 'PrerequisiteCycle', path: cycle });
    }
    const number = this.#draft?.number ?? (this.#published?.number ?? 0) + 1;
    this.#draft = { number, content, publishedAt: null };
    return ok(undefined);
  }

  publish(editorId: UserId, now: Date): Result<void, PublishError> {
    if (editorId !== this.authorId) {
      return err({ type: 'NotCourseAuthor' });
    }
    if (!this.#draft) {
      return err({ type: 'NoDraftToPublish' });
    }
    const { number, content } = this.#draft;
    const { exam } = content;
    const missing = missingParts(content);
    if (missing.length > 0 || exam === null) {
      return err({ type: 'IncompleteCourse', missing });
    }

    this.#published = { number, content, publishedAt: now };
    this.#draft = null;
    this.#events.push({
      type: 'CoursePublished',
      occurredAt: now,
      courseId: this.id,
      version: number,
      title: content.title,
      modules: content.modules.map((module) => ({
        id: module.id,
        lessonIds: module.lessons.map((lesson) => lesson.id),
      })),
      prerequisites: content.prerequisites,
      exam: { passingScore: exam.passingScore, maxAttempts: exam.maxAttempts },
    });
    return ok(undefined);
  }

  pullEvents(): readonly CoursePublished[] {
    const events = this.#events;
    this.#events = [];
    return events;
  }
}
