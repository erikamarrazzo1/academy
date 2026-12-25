import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Certification } from '../../src/contexts/certification/domain.ts';
import type {
  CourseId,
  PublishedCourse,
  VerificationCode,
} from '../../src/contexts/certification/types.ts';
import type { UserId } from '../../src/shared/types.ts';

const now = new Date('2026-01-01T10:00:00Z');
const later = new Date('2026-01-02T10:00:00Z');
const learnerId = 'ada' as UserId;
const authorId = 'grace' as UserId;

const course: PublishedCourse = {
  id: 'ddd' as CourseId,
  authorId,
  version: 2,
  title: 'Domain-Driven Design',
  exam: { passingScore: 70, maxAttempts: 2 },
};

const start = ({ exam = course.exam, courseCompletedAt = now as Date | null } = {}) =>
  Certification.restore({
    learnerId,
    course: { ...course, exam },
    courseCompletedAt,
    attempts: [],
    certificate: null,
  });

const takeExam = (certification: Certification, score: number, code = 'code', at = now) =>
  certification.takeExam(score, authorId, code as VerificationCode, at);

describe('Certification', () => {
  it('allows the exam only after the course is completed', () => {
    const certification = start({ courseCompletedAt: null });

    expect(takeExam(certification, 100)).toEqual({
      ok: false,
      error: { type: 'CourseNotCompleted' },
    });
    expect(certification.state).toMatchObject({ attempts: [], certificate: null });
    expect(takeExam(start(), 100).ok).toBe(true);
  });

  it('issues the certificate when the score reaches the passing score', () => {
    const certification = start();

    expect(takeExam(certification, 69)).toMatchObject({ value: { number: 1, passed: false } });
    expect(certification.state.certificate).toBeNull();

    expect(takeExam(certification, 70, 'code', later)).toEqual({
      ok: true,
      value: { number: 2, score: 70, passed: true, takenAt: later },
    });
    expect(certification.state.certificate).toEqual({
      verificationCode: 'code',
      learnerId,
      courseId: 'ddd',
      courseVersion: 2,
      courseTitle: 'Domain-Driven Design',
      issuedAt: later,
    });
  });

  it('rejects more attempts than allowed', () => {
    const certification = start();
    takeExam(certification, 0);
    takeExam(certification, 0);

    expect(takeExam(certification, 100)).toEqual({
      ok: false,
      error: { type: 'NoAttemptsLeft', maxAttempts: 2 },
    });
    expect(certification.state.certificate).toBeNull();
  });

  it('accepts results only from the author of the course', () => {
    const certification = start();

    for (const gradedBy of [learnerId, 'another teacher' as UserId]) {
      expect(certification.takeExam(100, gradedBy, 'code' as VerificationCode, now)).toEqual({
        ok: false,
        error: { type: 'NotCourseAuthor' },
      });
    }
    expect(certification.state).toMatchObject({ attempts: [], certificate: null });
  });

  it('never changes the certificate once issued', () => {
    const certification = start();
    takeExam(certification, 80);
    const restored = Certification.restore(certification.state);

    expect(takeExam(restored, 100, 'another code', later)).toEqual({
      ok: false,
      error: { type: 'ExamAlreadyPassed' },
    });
    expect(restored.state).toEqual(certification.state);
    expect(Object.isFrozen(restored.state.certificate)).toBe(true);
  });

  it.each([-1, 101, 70.5, Number.NaN])('rejects the score %d without using an attempt', (score) => {
    const certification = start();

    expect(takeExam(certification, score)).toEqual({ ok: false, error: { type: 'InvalidScore' } });
    expect(certification.state.attempts).toEqual([]);
  });

  it('keeps its invariants for any sequence of scores', () => {
    const exam = fc.record({
      passingScore: fc.integer({ min: 1, max: 100 }),
      maxAttempts: fc.integer({ min: 1, max: 5 }),
    });
    const scores = fc.array(fc.integer({ min: 0, max: 100 }), { maxLength: 10 });
    const courseCompletedAt = fc.constantFrom(now, null);

    fc.assert(
      fc.property(exam, scores, courseCompletedAt, (exam, scores, courseCompletedAt) => {
        const certification = start({ exam, courseCompletedAt });
        const codes = new Set<VerificationCode>();
        for (const [index, score] of scores.entries()) {
          takeExam(certification, score, `code-${index}`);
          const { certificate } = certification.state;
          if (certificate) {
            codes.add(certificate.verificationCode);
          }
        }

        const allowed = courseCompletedAt ? scores.slice(0, exam.maxAttempts) : [];
        const passedAt = allowed.findIndex((score) => score >= exam.passingScore);
        const taken = passedAt === -1 ? allowed : allowed.slice(0, passedAt + 1);

        expect(certification.state.attempts.map(({ score }) => score)).toEqual(taken);
        expect([...codes]).toEqual(passedAt === -1 ? [] : [`code-${passedAt}`]);
      }),
      { numRuns: 300 },
    );
  });
});
