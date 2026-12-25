import { z } from 'zod';
import { idSchema } from '../../shared/schemas.ts';
import type { CourseId, LessonId, ModuleId } from './types.ts';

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
