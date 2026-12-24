import { z } from 'zod';
import { type GraphQLModule, parseArgs, requireUser, valueOrThrow } from '../../shared/graphql.ts';
import { courseInputSchema, courseParamsSchema, toCourseResponse } from './schemas.ts';
import type { CatalogService } from './types.ts';

const typeDefs = /* GraphQL */ `
  extend type Query {
    "The published version is visible to everyone, the draft only to the author."
    course(id: ID!): Course
  }

  extend type Mutation {
    createCourse(input: CourseInput!): Course!
    editCourse(id: ID!, input: CourseInput!): Course!
    publishCourse(id: ID!): Course!
  }

  type Course {
    id: ID!
    authorId: ID!
    published: CourseVersion
    draft: CourseVersion
  }

  type CourseVersion {
    number: Int!
    "ISO 8601 date, null for a draft."
    publishedAt: String
    title: String!
    modules: [Module!]!
    prerequisites: [ID!]!
    exam: Exam
  }

  type Module {
    id: ID!
    title: String!
    lessons: [Lesson!]!
  }

  type Lesson {
    id: ID!
    title: String!
  }

  type Exam {
    passingScore: Int!
    maxAttempts: Int!
  }

  input CourseInput {
    title: String!
    modules: [ModuleInput!]
    prerequisites: [ID!]
    exam: ExamInput
  }

  "Omit the id of a new module, repeat it to keep an existing one."
  input ModuleInput {
    id: ID
    title: String!
    lessons: [LessonInput!]
  }

  "Omit the id of a new lesson, repeat it to keep an existing one."
  input LessonInput {
    id: ID
    title: String!
  }

  input ExamInput {
    passingScore: Int!
    maxAttempts: Int!
  }
`;

const createArgsSchema = z.object({ input: courseInputSchema });
const editArgsSchema = courseParamsSchema.extend({ input: courseInputSchema });

export function createCatalogGraphQL(service: CatalogService): GraphQLModule {
  return {
    typeDefs,
    resolvers: {
      Query: {
        course: async (_parent, args, { userId }) => {
          const { id } = parseArgs(courseParamsSchema, args);
          const course = await service.getCourse(userId, id);
          return course.ok ? toCourseResponse(course.value) : null;
        },
      },
      Mutation: {
        createCourse: async (_parent, args, context) => {
          const userId = requireUser(context);
          const { input } = parseArgs(createArgsSchema, args);
          return toCourseResponse(valueOrThrow(await service.createCourse(userId, input)));
        },
        editCourse: async (_parent, args, context) => {
          const userId = requireUser(context);
          const { id, input } = parseArgs(editArgsSchema, args);
          return toCourseResponse(valueOrThrow(await service.editCourse(userId, id, input)));
        },
        publishCourse: async (_parent, args, context) => {
          const userId = requireUser(context);
          const { id } = parseArgs(courseParamsSchema, args);
          return toCourseResponse(valueOrThrow(await service.publishCourse(userId, id)));
        },
      },
    },
  };
}
