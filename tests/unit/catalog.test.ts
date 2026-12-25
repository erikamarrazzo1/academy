import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  Course,
  createCourseContent,
  createExamDefinition,
  PrerequisiteGraph,
} from '../../src/contexts/catalog/domain.ts';
import type {
  CourseContentInput,
  CourseId,
  LessonId,
  ModuleId,
} from '../../src/contexts/catalog/types.ts';
import type { Result, UserId } from '../../src/shared/types.ts';

function unwrap<T>(result: Result<T, unknown>): T {
  if (!result.ok) {
    throw new Error(`Expected a success, got ${JSON.stringify(result.error)}`);
  }
  return result.value;
}

const emptyGraph = new PrerequisiteGraph(new Map());

const exam = unwrap(createExamDefinition({ passingScore: 70, maxAttempts: 3 }));

const completeInput = {
  title: 'Domain-Driven Design',
  modules: [
    {
      id: 'm1' as ModuleId,
      title: 'Strategic design',
      lessons: [
        { id: 'l1' as LessonId, title: 'Bounded contexts' },
        { id: 'l2' as LessonId, title: 'Context mapping' },
      ],
    },
  ],
  prerequisites: [],
  exam,
} satisfies CourseContentInput;

const contentWith = (overrides: Partial<CourseContentInput> = {}) =>
  unwrap(createCourseContent({ ...completeInput, ...overrides }));

const lesson = (id: string, title = 'Lesson') => ({ id: id as LessonId, title });
const module = (id: string, lessons = [lesson(`${id}-lesson`)], title = 'Module') => ({
  id: id as ModuleId,
  title,
  lessons,
});

describe('CourseContent', () => {
  it.each([
    ['a blank course title', { title: '  ' }, { type: 'BlankTitle', of: 'course' }],
    [
      'a blank module title',
      { modules: [module('m1', [], ' ')] },
      { type: 'BlankTitle', of: 'm1' },
    ],
    [
      'a blank lesson title',
      { modules: [module('m1', [lesson('l1', '')])] },
      { type: 'BlankTitle', of: 'l1' },
    ],
    [
      'a repeated module',
      { modules: [module('m1', []), module('m1', [])] },
      { type: 'DuplicateId', id: 'm1' },
    ],
    [
      'the same lesson in two modules',
      { modules: [module('m1', [lesson('l1')]), module('m2', [lesson('l1')])] },
      { type: 'DuplicateId', id: 'l1' },
    ],
  ])('rejects %s', (_case, overrides, error) => {
    expect(createCourseContent({ ...completeInput, ...overrides })).toEqual({ ok: false, error });
  });

  it('ignores repeated prerequisites', () => {
    const ddd = 'ddd' as CourseId;
    expect(contentWith({ prerequisites: [ddd, ddd] }).prerequisites).toEqual([ddd]);
  });

  it('is not affected by later changes to its input', () => {
    const lessons = [lesson('l1')];
    const content = contentWith({ modules: [module('m1', lessons)] });
    lessons.push(lesson('l2'));
    expect(content.modules[0]?.lessons).toHaveLength(1);
  });
});

describe('ExamDefinition', () => {
  it.each([1, 100])('accepts a passing score of %d', (passingScore) => {
    expect(createExamDefinition({ passingScore, maxAttempts: 1 }).ok).toBe(true);
  });

  it.each([0, 101, 70.5, Number.NaN])('rejects a passing score of %d', (passingScore) => {
    expect(createExamDefinition({ passingScore, maxAttempts: 1 })).toEqual({
      ok: false,
      error: { type: 'InvalidExamDefinition', field: 'passingScore' },
    });
  });

  it.each([0, -1, 1.5])('rejects %d attempts', (maxAttempts) => {
    expect(createExamDefinition({ passingScore: 70, maxAttempts })).toEqual({
      ok: false,
      error: { type: 'InvalidExamDefinition', field: 'maxAttempts' },
    });
  });
});

const now = new Date('2026-01-01T10:00:00Z');
const id = 'ddd' as CourseId;
const other = 'typescript' as CourseId;
const author = 'ada' as UserId;
const stranger = 'eve' as UserId;

const draftCourse = (content = contentWith()) =>
  unwrap(Course.create(id, author, content, emptyGraph));

const publishedCourse = (content = contentWith()) => {
  const course = draftCourse(content);
  unwrap(course.publish(author, now));
  course.pullEvents();
  return course;
};

describe('Course', () => {
  it('starts as a draft of version 1', () => {
    const course = draftCourse();
    expect(course.published).toBeNull();
    expect(course.draft?.number).toBe(1);
    expect(course.pullEvents()).toEqual([]);
  });

  it('replaces the draft in place while it is unpublished', () => {
    const course = draftCourse();
    unwrap(course.edit(author, contentWith({ title: 'Better title' }), emptyGraph));
    expect(course.draft).toMatchObject({ number: 1, content: { title: 'Better title' } });
  });

  it('announces its publication once', () => {
    const course = draftCourse(contentWith({ prerequisites: [other] }));
    unwrap(course.publish(author, now));

    expect(course.published?.number).toBe(1);
    expect(course.draft).toBeNull();
    expect(course.pullEvents()).toEqual([
      {
        type: 'CoursePublished',
        occurredAt: now,
        courseId: id,
        authorId: author,
        version: 1,
        title: 'Domain-Driven Design',
        modules: [{ id: 'm1', lessonIds: ['l1', 'l2'] }],
        prerequisites: [other],
        exam: { passingScore: 70, maxAttempts: 3 },
      },
    ]);
    expect(course.pullEvents()).toEqual([]);
  });

  it('can be edited and published only by its author', () => {
    const course = draftCourse();
    const draft = course.draft;
    const notAuthor = { ok: false, error: { type: 'NotCourseAuthor' } };

    expect(course.edit(stranger, contentWith({ title: 'Hijacked' }), emptyGraph)).toEqual(
      notAuthor,
    );
    expect(course.publish(stranger, now)).toEqual(notAuthor);
    expect(course.state).toEqual({ id, authorId: author, published: null, draft });
  });

  it('shows its draft only to its author', () => {
    const unpublished = draftCourse();
    expect(unpublished.visibleTo(author)).toEqual(unpublished.state);
    expect(unpublished.visibleTo(stranger)).toBeNull();
    expect(unpublished.visibleTo(null)).toBeNull();

    const course = publishedCourse();
    unwrap(course.edit(author, contentWith({ title: 'Second edition' }), emptyGraph));
    expect(course.visibleTo(author)?.draft?.number).toBe(2);
    expect(course.visibleTo(stranger)).toEqual({ ...course.state, draft: null });
  });

  it('cannot be published without changes', () => {
    expect(publishedCourse().publish(author, now)).toEqual({
      ok: false,
      error: { type: 'NoDraftToPublish' },
    });
  });

  it('reports everything that is missing when it is incomplete', () => {
    const empty = draftCourse(contentWith({ modules: [], exam: null }));
    expect(empty.publish(author, now)).toEqual({
      ok: false,
      error: { type: 'IncompleteCourse', missing: [{ part: 'modules' }, { part: 'exam' }] },
    });
    expect(empty.published).toBeNull();
    expect(empty.pullEvents()).toEqual([]);

    const moduleId = 'm1' as ModuleId;
    const withoutLessons = draftCourse(
      contentWith({ modules: [{ id: moduleId, title: 'Empty', lessons: [] }] }),
    );
    expect(withoutLessons.publish(author, now)).toEqual({
      ok: false,
      error: { type: 'IncompleteCourse', missing: [{ part: 'lessons', moduleId }] },
    });
  });

  it('opens a new version when edited after publication, leaving the published one intact', () => {
    const course = publishedCourse();
    const versionOne = course.published;

    unwrap(course.edit(author, contentWith({ title: 'Second edition' }), emptyGraph));
    expect(course.published).toBe(versionOne);
    expect(versionOne?.content.title).toBe('Domain-Driven Design');
    expect(course.draft?.number).toBe(2);

    unwrap(course.publish(author, now));
    expect(course.published).toMatchObject({ number: 2, content: { title: 'Second edition' } });
  });

  it('rejects an edit that closes a prerequisite cycle and keeps its draft', () => {
    const course = draftCourse();
    const draft = course.draft;
    const graph = new PrerequisiteGraph(new Map([[other, [id]]]));

    expect(course.edit(author, contentWith({ prerequisites: [other] }), graph)).toEqual({
      ok: false,
      error: { type: 'PrerequisiteCycle', path: [id, other, id] },
    });
    expect(course.draft).toBe(draft);
  });

  it('cannot require itself, not even at creation', () => {
    expect(Course.create(id, author, contentWith({ prerequisites: [id] }), emptyGraph)).toEqual({
      ok: false,
      error: { type: 'PrerequisiteCycle', path: [id, id] },
    });
  });

  it('is still bound by published prerequisites that the draft drops', () => {
    const course = publishedCourse(contentWith({ prerequisites: [other] }));
    unwrap(course.edit(author, contentWith(), emptyGraph));
    expect(course.prerequisites).toEqual([other]);

    unwrap(course.publish(author, now));
    expect(course.prerequisites).toEqual([]);
  });
});

type Edges = Map<CourseId, readonly CourseId[]>;

// Deliberately a different algorithm from the implementation: courses whose prerequisites
// are all satisfied are removed until none is left (acyclic) or none can be removed (cyclic).
function isAcyclic(edges: Edges): boolean {
  const remaining = new Map(edges);
  while (remaining.size > 0) {
    const free = [...remaining].filter(([, required]) => !required.some((id) => remaining.has(id)));
    if (free.length === 0) {
      return false;
    }
    for (const [id] of free) {
      remaining.delete(id);
    }
  }
  return true;
}

const courseId = fc.integer({ min: 0, max: 7 }).map((n) => `course-${n}` as CourseId);
const edits = fc.array(
  fc.record({ course: courseId, prerequisites: fc.uniqueArray(courseId, { maxLength: 4 }) }),
  { maxLength: 40 },
);

describe('PrerequisiteGraph', () => {
  it('rejects exactly the edits that would create a cycle', () => {
    fc.assert(
      fc.property(edits, (sequence) => {
        const edges: Edges = new Map();
        for (const { course, prerequisites } of sequence) {
          const cycle = new PrerequisiteGraph(edges).findCycle(course, prerequisites);
          const edited: Edges = new Map(edges).set(course, prerequisites);
          expect(cycle === null).toBe(isAcyclic(edited));

          if (cycle === null) {
            edges.set(course, prerequisites);
          } else {
            expect(cycle.at(0)).toBe(course);
            expect(cycle.at(-1)).toBe(course);
            for (const [i, required] of cycle.slice(1).entries()) {
              expect(edited.get(cycle[i] as CourseId)).toContain(required);
            }
          }
        }
      }),
      { numRuns: 500 },
    );
  });

  it('handles very long prerequisite chains', () => {
    const chain = Array.from({ length: 50_000 }, (_, n) => `course-${n}` as CourseId);
    const edges: Edges = new Map(chain.slice(1).map((id, i) => [id, [chain[i] as CourseId]]));
    const last = chain.at(-1) as CourseId;
    expect(new PrerequisiteGraph(edges).findCycle('course-0' as CourseId, [last])).not.toBeNull();
  });
});
