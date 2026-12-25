import { z } from 'zod';
import { idSchema } from '../../shared/schemas.ts';
import type { UserId } from '../../shared/types.ts';
import type { CourseId } from './types.ts';

export const coursePublishedSchema = z
  .object({
    courseId: idSchema<CourseId>(),
    version: z.number(),
    title: z.string(),
    exam: z.object({ passingScore: z.number(), maxAttempts: z.number() }),
  })
  .transform(({ courseId, ...course }) => ({ id: courseId, ...course }));

export const courseCompletedSchema = z.object({
  learnerId: idSchema<UserId>(),
  courseId: idSchema<CourseId>(),
  courseVersion: z.number(),
});
