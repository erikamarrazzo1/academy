import type { DatabasePool } from '../../shared/database.ts';
import type { EventSubscription } from '../../shared/types.ts';
import { createEnrollmentsRepo } from './repo.ts';
import { coursePublishedSchema } from './schemas.ts';
import { createEnrollmentsService } from './service.ts';

export type { CourseCompleted } from './types.ts';

export function createEnrollmentsModule({ pool }: { readonly pool: DatabasePool }) {
  const service = createEnrollmentsService({
    repo: createEnrollmentsRepo(pool),
    generateId: () => crypto.randomUUID(),
    now: () => new Date(),
  });
  const subscriptions: EventSubscription[] = [
    {
      type: 'CoursePublished',
      handle: ({ id, payload }) =>
        service.recordPublishedCourse(id, coursePublishedSchema.parse(payload)),
    },
  ];
  return { service, subscriptions };
}
