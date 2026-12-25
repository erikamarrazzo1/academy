import { err, ok } from '../../shared/types.ts';
import { Enrollment } from './domain.ts';
import type { EnrollmentId, EnrollmentsRepo, EnrollmentsService } from './types.ts';

export interface EnrollmentsServiceDeps {
  readonly repo: EnrollmentsRepo;
  readonly generateId: () => string;
  readonly now: () => Date;
}

export function createEnrollmentsService({
  repo,
  generateId,
  now,
}: EnrollmentsServiceDeps): EnrollmentsService {
  return {
    async recordPublishedCourse(eventId, course) {
      await repo.transaction(async (tx) => {
        if (await tx.markEventProcessed(eventId)) {
          await tx.savePublishedCourse(course);
        }
      });
    },

    async enroll(learnerId, courseId) {
      return repo.transaction(async (tx) => {
        const course = await tx.findLatestCourse(courseId);
        if (!course) {
          return err({ type: 'CourseNotFound' });
        }
        const completedCourses = await tx.findCompletedCourses(learnerId);
        const id = generateId() as EnrollmentId;
        const enrollment = Enrollment.create(id, learnerId, course, completedCourses);
        if (!enrollment.ok) {
          return enrollment;
        }
        const { state } = enrollment.value;
        return (await tx.insertEnrollment(state)) ? ok(state) : err({ type: 'AlreadyEnrolled' });
      });
    },

    async getEnrollment(learnerId, id) {
      const state = await repo.findEnrollment(learnerId, id);
      return state ? ok(state) : err({ type: 'EnrollmentNotFound' });
    },

    async completeLesson(learnerId, id, lessonId) {
      return repo.transaction(async (tx) => {
        const state = await tx.findEnrollmentForUpdate(learnerId, id);
        if (!state) {
          return err({ type: 'EnrollmentNotFound' });
        }
        const enrollment = Enrollment.restore(state);
        const completed = enrollment.completeLesson(lessonId, now());
        if (!completed.ok) {
          return completed;
        }
        await tx.saveProgress(enrollment.state, enrollment.pullEvents());
        return ok(enrollment.state);
      });
    },
  };
}
