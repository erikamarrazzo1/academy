import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Enrollment } from '../../src/contexts/enrollments/domain.ts';
import type {
  CourseId,
  EnrollmentId,
  LessonId,
  ModuleId,
  PublishedCourse,
} from '../../src/contexts/enrollments/types.ts';
import type { UserId } from '../../src/shared/types.ts';

const now = new Date('2026-01-01T10:00:00Z');
const later = new Date('2026-01-02T10:00:00Z');
const id = 'enrollment' as EnrollmentId;
const learnerId = 'ada' as UserId;
const typescript = 'typescript' as CourseId;
const testing = 'testing' as CourseId;

const outline = (moduleId: string, ...lessonIds: string[]) => ({
  id: moduleId as ModuleId,
  lessonIds: lessonIds as LessonId[],
});

const course: PublishedCourse = {
  id: 'ddd' as CourseId,
  version: 2,
  modules: [outline('m1', 'l1', 'l2'), outline('m2', 'l3')],
  prerequisites: [],
};

function enroll(modules = course.modules): Enrollment {
  const enrollment = Enrollment.create(id, learnerId, { ...course, modules }, new Set());
  if (!enrollment.ok) {
    throw new Error('Expected the enrollment to be accepted');
  }
  return enrollment.value;
}

const complete = (enrollment: Enrollment, lessonId: string, at = now) =>
  enrollment.completeLesson(lessonId as LessonId, at);

describe('Enrollment', () => {
  it('requires every prerequisite to be completed', () => {
    const advanced = { ...course, prerequisites: [typescript, testing] };

    expect(Enrollment.create(id, learnerId, advanced, new Set([typescript]))).toEqual({
      ok: false,
      error: { type: 'PrerequisitesNotCompleted', missing: [testing] },
    });
    expect(Enrollment.create(id, learnerId, advanced, new Set([typescript, testing])).ok).toBe(
      true,
    );
  });

  it('starts without progress on the version the learner enrolled in', () => {
    expect(enroll().state).toMatchObject({
      courseId: 'ddd',
      courseVersion: 2,
      completedLessons: [],
      completedAt: null,
    });
  });

  it('allows any lesson order inside a module and unlocks the next one at the end', () => {
    const enrollment = enroll();
    const locked = { ok: false, error: { type: 'ModuleLocked', blockedBy: 'm1' } };

    expect(complete(enrollment, 'l3')).toEqual(locked);
    expect(complete(enrollment, 'l2').ok).toBe(true);
    expect(complete(enrollment, 'l3')).toEqual(locked);
    expect(enrollment.completedModules).toEqual([]);

    expect(complete(enrollment, 'l1').ok).toBe(true);
    expect(enrollment.completedModules).toEqual(['m1']);
    expect(complete(enrollment, 'l3').ok).toBe(true);
  });

  it('rejects a lesson of another course', () => {
    expect(complete(enroll(), 'unknown')).toEqual({ ok: false, error: { type: 'LessonNotFound' } });
  });

  it('completes the course once, whatever is repeated afterwards', () => {
    const enrollment = enroll();
    for (const lessonId of ['l1', 'l2', 'l3']) {
      complete(enrollment, lessonId);
    }
    expect(enrollment.pullEvents()).toEqual([
      {
        type: 'CourseCompleted',
        occurredAt: now,
        learnerId,
        courseId: 'ddd',
        courseVersion: 2,
      },
    ]);

    const restored = Enrollment.restore(enrollment.state);
    for (const lessonId of ['l1', 'l2', 'l3']) {
      expect(complete(restored, lessonId, later).ok).toBe(true);
    }
    expect(restored.pullEvents()).toEqual([]);
    expect(restored.state).toEqual(enrollment.state);
  });

  it('keeps its invariants for any sequence of completions', () => {
    const moduleSizes = fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 4 });
    const scenario = moduleSizes.chain((sizes) => {
      const modules = sizes.map((size, m) =>
        outline(`m${m}`, ...Array.from({ length: size }, (_, l) => `m${m}-l${l}`)),
      );
      const lessonIds = modules.flatMap((module) => module.lessonIds);
      return fc.record({
        modules: fc.constant(modules),
        attempts: fc.array(fc.constantFrom(...lessonIds), { maxLength: 60 }),
      });
    });

    fc.assert(
      fc.property(scenario, ({ modules, attempts }) => {
        const enrollment = enroll(modules);
        const done = new Set<LessonId>();
        const events = [];

        // The second pass, in course order, always brings the course to its end.
        for (const lessonId of [...attempts, ...modules.flatMap((module) => module.lessonIds)]) {
          const moduleIndex = modules.findIndex((module) => module.lessonIds.includes(lessonId));
          const unlocked = modules
            .slice(0, moduleIndex)
            .flatMap((module) => module.lessonIds)
            .every((previous) => done.has(previous));

          expect(complete(enrollment, lessonId).ok).toBe(unlocked);
          if (unlocked) {
            done.add(lessonId);
          }
          events.push(...enrollment.pullEvents());

          const finished = done.size === modules.flatMap((module) => module.lessonIds).length;
          expect(new Set(enrollment.state.completedLessons)).toEqual(done);
          expect(enrollment.state.completedAt !== null).toBe(finished);
          expect(events).toHaveLength(finished ? 1 : 0);
        }
        expect(events).toHaveLength(1);
      }),
      { numRuns: 300 },
    );
  });
});
