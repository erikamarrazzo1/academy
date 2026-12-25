import { randomUUID } from 'node:crypto';
import { type QueryExecutorProvider, sql } from 'kysely';
import type { DatabasePool } from './database.ts';
import type { DomainEvent, EventSubscription } from './types.ts';

/** Call it in the transaction that saves the aggregate, so both are stored or neither is. */
export async function saveEvents(
  trx: QueryExecutorProvider,
  schema: string,
  events: readonly DomainEvent[],
): Promise<void> {
  for (const { type, occurredAt, ...payload } of events) {
    await sql`
      insert into ${sql.id(schema, 'outbox')} (event_id, type, payload, occurred_at)
      values (${randomUUID()}, ${type}, ${JSON.stringify(payload)}, ${occurredAt})
    `.execute(trx);
  }
}

/** Returns false if the event had already been handled by this context. */
export async function markEventProcessed(
  trx: QueryExecutorProvider,
  schema: string,
  eventId: string,
): Promise<boolean> {
  const { rows } = await sql`
    insert into ${sql.id(schema, 'processed_events')} (event_id) values (${eventId})
    on conflict do nothing returning event_id
  `.execute(trx);
  return rows.length > 0;
}

export interface EventDeliveryDeps {
  readonly pool: DatabasePool;
  /** Schemas of the contexts that raise events. */
  readonly schemas: readonly string[];
  readonly subscriptions: readonly EventSubscription[];
  readonly onError: (error: unknown) => void;
}

export interface EventDelivery {
  deliverPending(): Promise<void>;
  start(intervalMs: number): void;
  stop(): Promise<void>;
}

/** Delivers at least once and in no guaranteed order: handlers must cope with both. */
export function createEventDelivery({
  pool,
  schemas,
  subscriptions,
  onError,
}: EventDeliveryDeps): EventDelivery {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();
  let stopped = false;

  async function deliverPending(): Promise<void> {
    for (const schema of schemas) {
      const { rows } = await pool.query<{ event_id: string }>(
        `select event_id from ${schema}.outbox
         where published_at is null order by position limit 100`,
      );
      for (const { event_id } of rows) {
        // A failing event stays in the outbox for the next round, without blocking the others.
        await deliver(schema, event_id).catch(onError);
      }
    }
  }

  async function deliver(schema: string, eventId: string): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('begin');
      // Another process may be delivering the same event: skip it instead of waiting.
      const { rows } = await client.query(
        `select type, payload, occurred_at from ${schema}.outbox
         where event_id = $1 and published_at is null for update skip locked`,
        [eventId],
      );
      for (const { type, payload, occurred_at } of rows) {
        for (const subscription of subscriptions) {
          if (subscription.type === type) {
            await subscription.handle({ id: eventId, occurredAt: occurred_at, payload });
          }
        }
        await client.query(`update ${schema}.outbox set published_at = now() where event_id = $1`, [
          eventId,
        ]);
      }
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    deliverPending,

    start(intervalMs) {
      const schedule = () => {
        timer = setTimeout(() => {
          running = deliverPending()
            .catch(onError)
            .finally(() => {
              if (!stopped) {
                schedule();
              }
            });
        }, intervalMs);
      };
      schedule();
    },

    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
