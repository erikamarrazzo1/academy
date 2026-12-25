import { z } from 'zod';
import { idSchema } from '../../shared/schemas.ts';
import type { CourseId, EnrollmentId, LessonId, ModuleId } from './types.ts';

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
