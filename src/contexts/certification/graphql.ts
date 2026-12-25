import { readFileSync } from 'node:fs';
import { type GraphQLModule, parseArgs, requireRole, valueOrThrow } from '../../shared/graphql.ts';
import type { Resolvers } from './graphql.generated.ts';
import { certificateParamsSchema, certificationParamsSchema, examSchema } from './schemas.ts';
import type { Certificate, CertificationService, CertificationState } from './types.ts';

const typeDefs = readFileSync(new URL('./schema.graphql', import.meta.url), 'utf8');

const examAttemptArgsSchema = certificationParamsSchema.extend(examSchema.shape);

export function createCertificationGraphQL(service: CertificationService): GraphQLModule {
  const resolvers: Resolvers = {
    Query: {
      certification: async (_parent, args, context) => {
        const learnerId = requireRole(context, 'learner');
        const params = parseArgs(certificationParamsSchema, args);
        const certification = await service.getCertification({ learnerId, ...params });
        return certification.ok ? toCertificationResponse(certification.value) : null;
      },
      certificate: async (_parent, args) => {
        const { verificationCode } = parseArgs(certificateParamsSchema, args);
        const certificate = await service.verifyCertificate(verificationCode);
        return certificate.ok ? toCertificateResponse(certificate.value) : null;
      },
    },
    Mutation: {
      recordExamAttempt: async (_parent, args, context) => {
        const gradedBy = requireRole(context, 'teacher');
        const { score, ...key } = parseArgs(examAttemptArgsSchema, args);
        return toCertificationResponse(valueOrThrow(await service.takeExam(key, score, gradedBy)));
      },
    },
  };
  return { typeDefs, resolvers };
}

export function toCertificationResponse({
  learnerId,
  course,
  courseCompletedAt,
  attempts,
  certificate,
}: CertificationState) {
  return {
    learnerId,
    courseId: course.id,
    courseVersion: course.version,
    passingScore: course.exam.passingScore,
    maxAttempts: course.exam.maxAttempts,
    courseCompletedAt: courseCompletedAt?.toISOString() ?? null,
    attempts: attempts.map((attempt) => ({ ...attempt, takenAt: attempt.takenAt.toISOString() })),
    certificate: certificate && toCertificateResponse(certificate),
  };
}

export function toCertificateResponse(certificate: Certificate) {
  return { ...certificate, issuedAt: certificate.issuedAt.toISOString() };
}
