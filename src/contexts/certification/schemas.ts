import { z } from 'zod';
import { idSchema } from '../../shared/schemas.ts';
import type { UserId } from '../../shared/types.ts';
import type { CourseId, VerificationCode } from './types.ts';

const maxPostgresInteger = 2 ** 31 - 1;

export const certificationParamsSchema = z.object({
  courseId: idSchema<CourseId>(),
  courseVersion: z.coerce.number().int().min(1).max(maxPostgresInteger),
});

export const certificateParamsSchema = z.object({
  verificationCode: idSchema<VerificationCode>(),
});

export const examSchema = z.object({ score: z.number() }).meta({ example: { score: 85 } });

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
