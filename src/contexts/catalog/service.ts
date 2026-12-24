import { err, ok, type Result } from '../../shared/types.ts';
import { Course, createCourseContent, createExamDefinition, PrerequisiteGraph } from './domain.ts';
import type {
  CatalogRepo,
  CatalogService,
  CatalogTransaction,
  CourseContent,
  CourseId,
  CourseInput,
  InvalidContent,
  InvalidExamDefinition,
  LessonId,
  ModuleId,
  UnknownPrerequisites,
} from './types.ts';

export interface CatalogServiceDeps {
  readonly repo: CatalogRepo;
  readonly generateId: () => string;
  readonly now: () => Date;
}

export function createCatalogService({
  repo,
  generateId,
  now,
}: CatalogServiceDeps): CatalogService {
  function toContent(
    input: CourseInput,
  ): Result<CourseContent, InvalidContent | InvalidExamDefinition> {
    const exam = input.exam ? createExamDefinition(input.exam) : ok(null);
    if (!exam.ok) {
      return exam;
    }
    return createCourseContent({
      title: input.title,
      modules: (input.modules ?? []).map((module) => ({
        id: module.id ?? (generateId() as ModuleId),
        title: module.title,
        lessons: (module.lessons ?? []).map((lesson) => ({
          id: lesson.id ?? (generateId() as LessonId),
          title: lesson.title,
        })),
      })),
      prerequisites: input.prerequisites ?? [],
      exam: exam.value,
    });
  }

  return {
    async getCourse(viewerId, id) {
      const state = await repo.findCourse(id);
      const visible = state && Course.restore(state).visibleTo(viewerId);
      return visible ? ok(visible) : err({ type: 'CourseNotFound' });
    },

    async createCourse(authorId, input) {
      const content = toContent(input);
      if (!content.ok) {
        return content;
      }
      return repo.transaction(async (tx) => {
        const graph = await loadGraph(tx, content.value);
        if (!graph.ok) {
          return graph;
        }
        const id = generateId() as CourseId;
        const course = Course.create(id, authorId, content.value, graph.value);
        if (!course.ok) {
          return course;
        }
        return save(tx, course.value);
      });
    },

    async editCourse(editorId, id, input) {
      const content = toContent(input);
      if (!content.ok) {
        return content;
      }
      return repo.transaction(async (tx) => {
        const graph = await loadGraph(tx, content.value);
        if (!graph.ok) {
          return graph;
        }
        const state = await tx.findCourseForUpdate(id);
        if (!state) {
          return err({ type: 'CourseNotFound' });
        }
        const course = Course.restore(state);
        const edited = course.edit(editorId, content.value, graph.value);
        return edited.ok ? save(tx, course) : edited;
      });
    },

    async publishCourse(editorId, id) {
      return repo.transaction(async (tx) => {
        const state = await tx.findCourseForUpdate(id);
        if (!state) {
          return err({ type: 'CourseNotFound' });
        }
        const course = Course.restore(state);
        const published = course.publish(editorId, now());
        return published.ok ? save(tx, course) : published;
      });
    },
  };
}

async function loadGraph(
  tx: CatalogTransaction,
  { prerequisites }: CourseContent,
): Promise<Result<PrerequisiteGraph, UnknownPrerequisites>> {
  const courses = await tx.lockPrerequisites();
  const unknown = prerequisites.filter((id) => !courses.has(id));
  return unknown.length > 0
    ? err({ type: 'UnknownPrerequisites', ids: unknown })
    : ok(new PrerequisiteGraph(courses));
}

async function save(tx: CatalogTransaction, course: Course) {
  await tx.save(course.state, course.pullEvents());
  return ok(course.state);
}
