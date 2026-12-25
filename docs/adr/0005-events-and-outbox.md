# 5. Domain events and transactional outbox

## Context

When a course is completed, `certification` must know. If the event were sent after the commit, a crash in between would lose it. If it were sent before, a rollback would announce something that never happened.

## Decision

- Each context that raises events writes them to its `outbox` table, in the transaction that saves the aggregate.
- The application polls the outboxes every second and calls the subscribed handlers in process.
- A handler records the event id in `processed_events` in the same transaction as its changes.
- An event is marked as delivered only when every handler succeeds. Otherwise it is retried.

Handlers rely on neither uniqueness nor order. `certification` stores each fact as it arrives and lets the learner take the exam when it has them all. A unique constraint is the last protection against a second certificate.

## Alternatives

- **An in-memory event bus** is simpler and loses events on a crash.
- **A message broker** such as RabbitMQ or Kafka still needs an outbox, and adds a service to run for a single process.
- **`LISTEN/NOTIFY`** lowers the delay, but notifications can be missed, so polling would stay.

## Consequences

- Events survive a crash and are handled effectively once.
- Other contexts see a change after about a second.
- A handler that always fails is retried forever. The README lists what production would need.
- Replacing the delivery with a broker would not change domains or handlers.
