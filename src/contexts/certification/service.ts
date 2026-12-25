import { err, ok } from '../../shared/types.ts';
import { Certification } from './domain.ts';
import type { CertificationRepo, CertificationService, VerificationCode } from './types.ts';

export interface CertificationServiceDeps {
  repo: CertificationRepo;
  /** Codes are public and prove a certificate, so they must be impossible to guess. */
  generateCode: () => string;
  now: () => Date;
}

export function createCertificationService({
  repo,
  generateCode,
  now,
}: CertificationServiceDeps): CertificationService {
  return {
    async recordPublishedCourse(eventId, course) {
      await repo.transaction(async (tx) => {
        if (await tx.markEventProcessed(eventId)) {
          await tx.savePublishedCourse(course);
        }
      });
    },

    async recordCourseCompletion(eventId, key, completedAt) {
      await repo.transaction(async (tx) => {
        if (await tx.markEventProcessed(eventId)) {
          await tx.saveCourseCompletion(key, completedAt);
        }
      });
    },

    async takeExam(key, score, gradedBy) {
      return repo.transaction(async (tx) => {
        const state = await tx.findCertificationForUpdate(key);
        if (!state) {
          return err({ type: 'CourseNotFound' });
        }
        const certification = Certification.restore(state);
        const attempt = certification.takeExam(
          score,
          gradedBy,
          generateCode() as VerificationCode,
          now(),
        );
        if (!attempt.ok) {
          return attempt;
        }
        await tx.saveAttempt(key, attempt.value, certification.state.certificate);
        return ok(certification.state);
      });
    },

    async getCertification(key) {
      const state = await repo.findCertification(key);
      return state ? ok(state) : err({ type: 'CourseNotFound' });
    },

    async verifyCertificate(code) {
      const certificate = await repo.findCertificate(code);
      return certificate ? ok(certificate) : err({ type: 'CertificateNotFound' });
    },
  };
}
