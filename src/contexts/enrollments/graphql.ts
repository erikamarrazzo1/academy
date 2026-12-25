import { readFileSync } from 'node:fs';
import { type GraphQLModule, parseArgs, requireRole, valueOrThrow } from '../../shared/graphql.ts';
import type { Resolvers } from './graphql.generated.ts';
import { enrollmentParamsSchema, enrollSchema, lessonParamsSchema } from './schemas.ts';
import type { EnrollmentState, EnrollmentsService } from './types.ts';

const typeDefs = readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8');

export function createEnrollmentsGraphQL(service: EnrollmentsService): GraphQLModule {
  const resolvers: Resolvers = {
    Query: {
      enrollment: async (_parent, args, context) => {
        const userId = requireRole(context, 'learner');
        const { id } = parseArgs(enrollmentParamsSchema, args);
        const enrollment = await service.getEnrollment(userId, id);
        return enrollment.ok ? toEnrollmentResponse(enrollment.value) : null;
      },
    },
    Mutation: {
      enroll: async (_parent, args, context) => {
        const userId = requireRole(context, 'learner');
        const { courseId } = parseArgs(enrollSchema, args);
        return toEnrollmentResponse(valueOrThrow(await service.enroll(userId, courseId)));
      },
      completeLesson: async (_parent, args, context) => {
        const userId = requireRole(context, 'learner');
        const { id, lessonId } = parseArgs(lessonParamsSchema, args);
        return toEnrollmentResponse(
          valueOrThrow(await service.completeLesson(userId, id, lessonId)),
        );
      },
    },
  };
  return { typeDefs, resolvers };
}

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
