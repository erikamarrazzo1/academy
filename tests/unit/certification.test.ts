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

const course: PublishedCourse = {
  id: 'ddd' as CourseId,
  version: 2,
  title: 'Domain-Driven Design',
  exam: { passingScore: 70, maxAttempts: 2 },
};

function completed(): Certification {
  const certification = Certification.create(learnerId, course);
  certification.completeCourse(now);
  return certification;
}

const takeExam = (certification: Certification, score: number, code = 'code', at = now) =>
  certification.takeExam(score, code as VerificationCode, at);

describe('Certification', () => {
  it('allows the exam only after the course is completed', () => {
    const certification = Certification.create(learnerId, course);

    expect(takeExam(certification, 100)).toEqual({
      ok: false,
      error: { type: 'CourseNotCompleted' },
    });
    expect(certification.state).toMatchObject({ attempts: [], certificate: null });

    certification.completeCourse(now);
    expect(takeExam(certification, 100).ok).toBe(true);
  });

  it('issues the certificate when the score reaches the passing score', () => {
    const certification = completed();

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
    const certification = completed();
    takeExam(certification, 0);
    takeExam(certification, 0);

    expect(takeExam(certification, 100)).toEqual({
      ok: false,
      error: { type: 'NoAttemptsLeft', maxAttempts: 2 },
    });
    expect(certification.state.certificate).toBeNull();
  });

  it('never changes the certificate once issued', () => {
    const certification = completed();
    takeExam(certification, 80);
    const restored = Certification.restore(certification.state);

    restored.completeCourse(later);
    expect(takeExam(restored, 100, 'another code', later)).toEqual({
      ok: false,
      error: { type: 'ExamAlreadyPassed' },
    });
    expect(restored.state).toEqual(certification.state);
    expect(Object.isFrozen(restored.state.certificate)).toBe(true);
  });

  it.each([-1, 101, 70.5, Number.NaN])('rejects the score %d without using an attempt', (score) => {
    const certification = completed();

    expect(takeExam(certification, score)).toEqual({ ok: false, error: { type: 'InvalidScore' } });
    expect(certification.state.attempts).toEqual([]);
  });

  it('keeps its invariants for any sequence of completions and attempts', () => {
    const exam = fc.record({
      passingScore: fc.integer({ min: 1, max: 100 }),
      maxAttempts: fc.integer({ min: 1, max: 5 }),
    });
    const steps = fc.array(
      fc.oneof(fc.constant('complete' as const), fc.integer({ min: 0, max: 100 })),
      { maxLength: 15 },
    );

    fc.assert(
      fc.property(exam, steps, (exam, steps) => {
        const certification = Certification.create(learnerId, { ...course, exam });
        const codes = new Set<VerificationCode>();

        for (const [index, step] of steps.entries()) {
          if (step === 'complete') {
            certification.completeCourse(now);
          } else {
            takeExam(certification, step, `code-${index}`);
          }
          const { certificate } = certification.state;
          if (certificate) {
            codes.add(certificate.verificationCode);
          }
        }

        const firstCompletion = steps.indexOf('complete');
        const scores =
          firstCompletion === -1
            ? []
            : steps.slice(firstCompletion).filter((step) => step !== 'complete');
        const allowed = scores.slice(0, exam.maxAttempts);
        const passedAt = allowed.findIndex((score) => score >= exam.passingScore);
        const taken = passedAt === -1 ? allowed : allowed.slice(0, passedAt + 1);

        expect(certification.state.attempts.map(({ score }) => score)).toEqual(taken);
        expect(codes.size).toBe(passedAt === -1 ? 0 : 1);
      }),
      { numRuns: 300 },
    );
  });
});
