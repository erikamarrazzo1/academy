import { type GraphQLModule, parseArgs, requireUser, valueOrThrow } from '../../shared/graphql.ts';
import {
  enrollmentParamsSchema,
  enrollSchema,
  lessonParamsSchema,
  toEnrollmentResponse,
} from './schemas.ts';
import type { EnrollmentsService } from './types.ts';

const typeDefs = /* GraphQL */ `
  extend type Query {
    "Visible only to the enrolled learner."
    enrollment(id: ID!): Enrollment
  }

  extend type Mutation {
    "Enrolls in the latest published version of the course."
    enroll(courseId: ID!): Enrollment!
    completeLesson(id: ID!, lessonId: ID!): Enrollment!
  }

  type Enrollment {
    id: ID!
    learnerId: ID!
    courseId: ID!
    courseVersion: Int!
    "ISO 8601 date, null until every lesson is completed."
    completedAt: String
    modules: [ModuleProgress!]!
  }

  type ModuleProgress {
    id: ID!
    lessons: [LessonProgress!]!
  }

  type LessonProgress {
    id: ID!
    completed: Boolean!
  }
`;

export function createEnrollmentsGraphQL(service: EnrollmentsService): GraphQLModule {
  return {
    typeDefs,
    resolvers: {
      Query: {
        enrollment: async (_parent, args, context) => {
          const userId = requireUser(context);
          const { id } = parseArgs(enrollmentParamsSchema, args);
          const enrollment = await service.getEnrollment(userId, id);
          return enrollment.ok ? toEnrollmentResponse(enrollment.value) : null;
        },
      },
      Mutation: {
        enroll: async (_parent, args, context) => {
          const userId = requireUser(context);
          const { courseId } = parseArgs(enrollSchema, args);
          return toEnrollmentResponse(valueOrThrow(await service.enroll(userId, courseId)));
        },
        completeLesson: async (_parent, args, context) => {
          const userId = requireUser(context);
          const { id, lessonId } = parseArgs(lessonParamsSchema, args);
          return toEnrollmentResponse(
            valueOrThrow(await service.completeLesson(userId, id, lessonId)),
          );
        },
      },
    },
  };
}
