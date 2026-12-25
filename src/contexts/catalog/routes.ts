import type { FastifyReply } from 'fastify';
import { getUserId, type HttpServer, requireUserId } from '../../shared/server.ts';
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
    server.post('/courses', async (request, reply) => {
      const userId = requireUserId(request);
      const input = courseInputSchema.parse(request.body);
      return send(reply, await service.createCourse(userId, input), 201);
    });

    server.get('/courses/:id', async (request, reply) => {
      const { id } = courseParamsSchema.parse(request.params);
      return send(reply, await service.getCourse(getUserId(request), id));
    });

    server.put('/courses/:id', async (request, reply) => {
      const userId = requireUserId(request);
      const { id } = courseParamsSchema.parse(request.params);
      const input = courseInputSchema.parse(request.body);
      return send(reply, await service.editCourse(userId, id, input));
    });

    server.post('/courses/:id/publish', async (request, reply) => {
      const userId = requireUserId(request);
      const { id } = courseParamsSchema.parse(request.params);
      return send(reply, await service.publishCourse(userId, id));
    });
  };
}

function send(reply: FastifyReply, result: Result<CourseState, CatalogError>, status = 200) {
  return result.ok
    ? reply.code(status).send(toCourseResponse(result.value))
    : reply.code(statusByError[result.error.type]).send({ error: result.error });
}
