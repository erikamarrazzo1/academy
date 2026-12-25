import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { type GraphQLModule, parseArgs, requireRole, valueOrThrow } from '../../shared/graphql.ts';
import type { Resolvers } from './graphql.generated.ts';
import { courseInputSchema, courseParamsSchema } from './schemas.ts';
import type { CatalogService, CourseState, CourseVersion } from './types.ts';

const typeDefs = readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8');

const createArgsSchema = z.object({ input: courseInputSchema });
const editArgsSchema = courseParamsSchema.extend({ input: courseInputSchema });

export function createCatalogGraphQL(service: CatalogService): GraphQLModule {
  const resolvers: Resolvers = {
    Query: {
      course: async (_parent, args, { user }) => {
        const { id } = parseArgs(courseParamsSchema, args);
        const course = await service.getCourse(user?.id ?? null, id);
        return course.ok ? toCourseResponse(course.value) : null;
      },
    },
    Mutation: {
      createCourse: async (_parent, args, context) => {
        const userId = requireRole(context, 'teacher');
        const { input } = parseArgs(createArgsSchema, args);
        return toCourseResponse(valueOrThrow(await service.createCourse(userId, input)));
      },
      editCourse: async (_parent, args, context) => {
        const userId = requireRole(context, 'teacher');
        const { id, input } = parseArgs(editArgsSchema, args);
        return toCourseResponse(valueOrThrow(await service.editCourse(userId, id, input)));
      },
      publishCourse: async (_parent, args, context) => {
        const userId = requireRole(context, 'teacher');
        const { id } = parseArgs(courseParamsSchema, args);
        return toCourseResponse(valueOrThrow(await service.publishCourse(userId, id)));
      },
    },
  };
  return { typeDefs, resolvers };
}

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
