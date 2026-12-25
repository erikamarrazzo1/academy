import type { FastifyReply } from 'fastify';
import { bearerAuth, type HttpServer, requireRole } from '../../shared/server.ts';
import type { Result } from '../../shared/types.ts';
import { toEnrollmentResponse } from './graphql.ts';
import { enrollmentParamsSchema, enrollSchema, lessonParamsSchema } from './schemas.ts';
import type { EnrollmentState, EnrollmentsError, EnrollmentsService } from './types.ts';

const statusByError: Record<EnrollmentsError['type'], number> = {
  CourseNotFound: 404,
  EnrollmentNotFound: 404,
  LessonNotFound: 404,
  AlreadyEnrolled: 409,
  ModuleLocked: 409,
  PrerequisitesNotCompleted: 409,
};

export function createEnrollmentsRoutes(service: EnrollmentsService) {
  return async (server: HttpServer): Promise<void> => {
    server.post(
      '/enrollments',
      {
        schema: {
          tags: ['enrollments'],
          summary: 'Enroll in a course',
          security: bearerAuth,
          body: enrollSchema,
        },
      },
      async (request, reply) => {
        const userId = requireRole(request, 'learner');
        const { courseId } = request.body;
        return send(reply, await service.enroll(userId, courseId), 201);
      },
    );

    server.get(
      '/enrollments/:id',
      {
        schema: {
          tags: ['enrollments'],
          summary: 'Get an enrollment',
          security: bearerAuth,
          params: enrollmentParamsSchema,
        },
      },
      async (request, reply) => {
        const userId = requireRole(request, 'learner');
        const { id } = request.params;
        return send(reply, await service.getEnrollment(userId, id));
      },
    );

    server.post(
      '/enrollments/:id/lessons/:lessonId/complete',
      {
        schema: {
          tags: ['enrollments'],
          summary: 'Complete a lesson',
          security: bearerAuth,
          params: lessonParamsSchema,
        },
      },
      async (request, reply) => {
        const userId = requireRole(request, 'learner');
        const { id, lessonId } = request.params;
        return send(reply, await service.completeLesson(userId, id, lessonId));
      },
    );
  };
}

function send(
  reply: FastifyReply,
  result: Result<EnrollmentState, EnrollmentsError>,
  status = 200,
) {
  return result.ok
    ? reply.code(status).send(toEnrollmentResponse(result.value))
    : reply.code(statusByError[result.error.type]).send({ error: result.error });
}
