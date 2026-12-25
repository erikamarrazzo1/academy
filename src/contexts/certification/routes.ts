import type { FastifyReply } from 'fastify';
import { type HttpServer, requireUserId } from '../../shared/server.ts';
import { toCertificateResponse, toCertificationResponse } from './graphql.ts';
import { certificateParamsSchema, certificationParamsSchema, examSchema } from './schemas.ts';
import type { CertificationError, CertificationService } from './types.ts';

const statusByError: Record<CertificationError['type'], number> = {
  CertificateNotFound: 404,
  CourseNotFound: 404,
  CourseNotCompleted: 409,
  ExamAlreadyPassed: 409,
  NoAttemptsLeft: 409,
  InvalidScore: 422,
};

export function createCertificationRoutes(service: CertificationService) {
  return async (server: HttpServer): Promise<void> => {
    server.get('/certifications/:courseId/:courseVersion', async (request, reply) => {
      const learnerId = requireUserId(request);
      const params = certificationParamsSchema.parse(request.params);
      const result = await service.getCertification({ learnerId, ...params });
      return result.ok
        ? reply.send(toCertificationResponse(result.value))
        : sendError(reply, result.error);
    });

    server.post('/certifications/:courseId/:courseVersion/attempts', async (request, reply) => {
      const learnerId = requireUserId(request);
      const params = certificationParamsSchema.parse(request.params);
      const { score } = examSchema.parse(request.body);
      const result = await service.takeExam({ learnerId, ...params }, score);
      return result.ok
        ? reply.code(201).send(toCertificationResponse(result.value))
        : sendError(reply, result.error);
    });

    server.get('/certificates/:verificationCode', async (request, reply) => {
      const { verificationCode } = certificateParamsSchema.parse(request.params);
      const result = await service.verifyCertificate(verificationCode);
      return result.ok
        ? reply.send(toCertificateResponse(result.value))
        : sendError(reply, result.error);
    });
  };
}

function sendError(reply: FastifyReply, error: CertificationError) {
  return reply.code(statusByError[error.type]).send({ error });
}
