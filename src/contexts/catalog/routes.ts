import type { FastifyReply } from 'fastify';
import { bearerAuth, type HttpServer, requireRole } from '../../shared/server.ts';
import type { Result } from '../../shared/types.ts';
import { toCourseResponse } from './graphql.ts';
import { courseInputSchema, courseParamsSchema } from './schemas.ts';
import type { CatalogError, CatalogService, CourseState } from './types.ts';

const statusByError: Record<CatalogError['type'], number> = {
  NotCourseAuthor: 403,
  CourseNotFound: 404,
  NoDraftToPublish: 409,
  PrerequisiteCycle: 409,
  BlankTitle: 422,
  DuplicateId: 422,
  IncompleteCourse: 422,
  InvalidExamDefinition: 422,
  UnknownPrerequisites: 422,
};

export function createCatalogRoutes(service: CatalogService) {
  return async (server: HttpServer): Promise<void> => {
    server.post(
      '/courses',
      {
        schema: {
          tags: ['catalog'],
          summary: 'Create a course',
          security: bearerAuth,
          body: courseInputSchema,
        },
      },
      async (request, reply) => {
        const userId = requireRole(request, 'teacher');
        const input = request.body;
        return send(reply, await service.createCourse(userId, input), 201);
      },
    );

    server.get(
      '/courses/:id',
      {
        schema: {
          tags: ['catalog'],
          summary: 'Get a course',
          security: bearerAuth,
          params: courseParamsSchema,
        },
      },
      async (request, reply) => {
        const { id } = request.params;
        return send(reply, await service.getCourse(request.user?.id ?? null, id));
      },
    );

    server.put(
      '/courses/:id',
      {
        schema: {
          tags: ['catalog'],
          summary: 'Edit a course',
          security: bearerAuth,
          params: courseParamsSchema,
          body: courseInputSchema,
        },
      },
      async (request, reply) => {
        const userId = requireRole(request, 'teacher');
        const { id } = request.params;
        const input = request.body;
        return send(reply, await service.editCourse(userId, id, input));
      },
    );

    server.post(
      '/courses/:id/publish',
      {
        schema: {
          tags: ['catalog'],
          summary: 'Publish the draft',
          security: bearerAuth,
          params: courseParamsSchema,
        },
      },
      async (request, reply) => {
        const userId = requireRole(request, 'teacher');
        const { id } = request.params;
        return send(reply, await service.publishCourse(userId, id));
      },
    );
  };
}

function send(reply: FastifyReply, result: Result<CourseState, CatalogError>, status = 200) {
  return result.ok
    ? reply.code(status).send(toCourseResponse(result.value))
    : reply.code(statusByError[result.error.type]).send({ error: result.error });
}
