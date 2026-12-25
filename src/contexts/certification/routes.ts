import type { FastifyReply } from 'fastify';
import { bearerAuth, type HttpServer, requireRole } from '../../shared/server.ts';
import { toCertificateResponse, toCertificationResponse } from './graphql.ts';
import { certificateParamsSchema, certificationParamsSchema, examSchema } from './schemas.ts';
import type { CertificationError, CertificationService } from './types.ts';

const statusByError: Record<CertificationError['type'], number> = {
  NotCourseAuthor: 403,
  CertificateNotFound: 404,
  CourseNotFound: 404,
  CourseNotCompleted: 409,
  ExamAlreadyPassed: 409,
  NoAttemptsLeft: 409,
  InvalidScore: 422,
};

export function createCertificationRoutes(service: CertificationService) {
  return async (server: HttpServer): Promise<void> => {
    server.get(
      '/certifications/:courseId/:courseVersion',
      {
        schema: {
          tags: ['certification'],
          summary: 'Get exam attempts and certificate',
          security: bearerAuth,
          params: certificationParamsSchema,
        },
      },
      async (request, reply) => {
        const learnerId = requireRole(request, 'learner');
        const params = request.params;
        const result = await service.getCertification({ learnerId, ...params });
        return result.ok
          ? reply.send(toCertificationResponse(result.value))
          : sendError(reply, result.error);
      },
    );

    server.post(
      '/certifications/:courseId/:courseVersion/attempts',
      {
        schema: {
          tags: ['certification'],
          summary: 'Record the result of an exam',
          security: bearerAuth,
          params: certificationParamsSchema,
          body: examSchema,
        },
      },
      async (request, reply) => {
        const gradedBy = requireRole(request, 'teacher');
        const params = request.params;
        const { learnerId, score } = request.body;
        const result = await service.takeExam({ learnerId, ...params }, score, gradedBy);
        return result.ok
          ? reply.code(201).send(toCertificationResponse(result.value))
          : sendError(reply, result.error);
      },
    );

    server.get(
      '/certificates/:verificationCode',
      {
        schema: {
          tags: ['certification'],
          summary: 'Verify a certificate',
          params: certificateParamsSchema,
        },
      },
      async (request, reply) => {
        const { verificationCode } = request.params;
        const result = await service.verifyCertificate(verificationCode);
        return result.ok
          ? reply.send(toCertificateResponse(result.value))
          : sendError(reply, result.error);
      },
    );
  };
}

function sendError(reply: FastifyReply, error: CertificationError) {
  return reply.code(statusByError[error.type]).send({ error });
}
