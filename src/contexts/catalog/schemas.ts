import { z } from 'zod';
import { idSchema } from '../../shared/schemas.ts';
import type { CourseId, CourseState, CourseVersion, LessonId, ModuleId } from './types.ts';

export const courseParamsSchema = z.object({ id: idSchema<CourseId>() });

// GraphQL clients may send null for an optional field, so null and missing mean the same.
const optionalId = <Id extends string>() =>
  idSchema<Id>()
    .nullish()
    .transform((id) => id ?? undefined);

const lessonSchema = z.object({ id: optionalId<LessonId>(), title: z.string() });

const moduleSchema = z.object({
  id: optionalId<ModuleId>(),
  title: z.string(),
  lessons: z
    .array(lessonSchema)
    .nullish()
    .transform((lessons) => lessons ?? []),
});

export const courseInputSchema = z.object({
  title: z.string(),
  modules: z
    .array(moduleSchema)
    .nullish()
    .transform((modules) => modules ?? []),
  prerequisites: z
    .array(idSchema<CourseId>())
    .nullish()
    .transform((prerequisites) => prerequisites ?? []),
  exam: z
    .object({ passingScore: z.number(), maxAttempts: z.number() })
    .nullish()
    .transform((exam) => exam ?? null),
});

export function toCourseResponse({ id, authorId, published, draft }: CourseState) {
  return {
    id,
    authorId,
    published: published && toVersionResponse(published),
    draft: draft && toVersionResponse(draft),
  };
}

function toVersionResponse({ number, publishedAt, content }: CourseVersion) {
  return { number, publishedAt: publishedAt?.toISOString() ?? null, ...content };
}
