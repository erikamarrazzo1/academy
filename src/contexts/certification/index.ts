import type { DatabasePool } from '../../shared/database.ts';
import type { EventSubscription } from '../../shared/types.ts';
import { createCertificationGraphQL } from './graphql.ts';
import { createCertificationRepo } from './repo.ts';
import { createCertificationRoutes } from './routes.ts';
import { courseCompletedSchema, coursePublishedSchema } from './schemas.ts';
import { createCertificationService } from './service.ts';

export function createCertificationModule({ pool }: { pool: DatabasePool }) {
  const service = createCertificationService({
    repo: createCertificationRepo(pool),
    generateCode: () => crypto.randomUUID(),
    now: () => new Date(),
  });
  const subscriptions: EventSubscription[] = [
    {
      type: 'CoursePublished',
      handle: ({ id, payload }) =>
        service.recordPublishedCourse(id, coursePublishedSchema.parse(payload)),
    },
    {
      type: 'CourseCompleted',
      handle: ({ id, occurredAt, payload }) =>
        service.recordCourseCompletion(id, courseCompletedSchema.parse(payload), occurredAt),
    },
  ];
  return {
    service,
    subscriptions,
    routes: createCertificationRoutes(service),
    graphql: createCertificationGraphQL(service),
  };
}
