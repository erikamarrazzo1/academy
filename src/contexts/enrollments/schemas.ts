import { z } from 'zod';
import { idSchema } from '../../shared/schemas.ts';
import type { CourseId, EnrollmentId, EnrollmentState, LessonId, ModuleId } from './types.ts';

export const enrollSchema = z.object({ courseId: idSchema<CourseId>() });

export const enrollmentParamsSchema = z.object({ id: idSchema<EnrollmentId>() });

export const lessonParamsSchema = enrollmentParamsSchema.extend({
  lessonId: idSchema<LessonId>(),
});

export const coursePublishedSchema = z
  .object({
    courseId: idSchema<CourseId>(),
    version: z.number(),
    modules: z.array(
      z.object({ id: idSchema<ModuleId>(), lessonIds: z.array(idSchema<LessonId>()) }),
    ),
    prerequisites: z.array(idSchema<CourseId>()),
  })
  .transform(({ courseId, ...course }) => ({ id: courseId, ...course }));

export function toEnrollmentResponse(enrollment: EnrollmentState) {
  const { id, learnerId, courseId, courseVersion, modules, completedAt } = enrollment;
  const completedLessons = new Set(enrollment.completedLessons);
  return {
    id,
    learnerId,
    courseId,
    courseVersion,
    completedAt: completedAt?.toISOString() ?? null,
    modules: modules.map((module) => ({
      id: module.id,
      lessons: module.lessonIds.map((lessonId) => ({
        id: lessonId,
        completed: completedLessons.has(lessonId),
      })),
    })),
  };
}
