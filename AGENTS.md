# AGENTS.md

Instructions for AI coding agents. Read `README.md` first for the architecture and the use cases, and `docs/adr` for the reasons behind the design.

## Commands

```bash
npm run lint                # formatting and lint, `npm run format` fixes them
npm run typecheck
npm run arch                # architecture rules
npm run test:unit
npm run test:integration    # needs Docker running
npx vitest run --project integration tests/integration/certification.test.ts
npm run codegen             # after a change to a .graphql file
docker compose up -d --build --wait api
```

Run all the checks before calling a change done. Node.js 24 is required.

## Domain

### Vocabulary

- **Course**: owned by the teacher who created it, its _author_. It has numbered versions.
- **Version**: the content of a course at one point: modules, lessons, prerequisites and exam. _Draft_ until published, then immutable.
- **Prerequisite**: another course to complete before enrolling. It points to a course, not to a version.
- **Enrollment**: one learner in one course version, with the completed lessons.
- **Exam attempt**: a score from 0 to 100, recorded by the author of the course.
- **Certification**: the path of one learner to the certificate of one course version: completion, attempts, certificate.
- **Certificate**: the proof of a passed exam, with a public verification code.

### Events

| Event             | Raised by     | Reaction                                                              |
| ----------------- | ------------- | --------------------------------------------------------------------- |
| `CoursePublished` | `catalog`     | `enrollments` and `certification` store what they need of the version |
| `CourseCompleted` | `enrollments` | `certification` stores the completion, which makes the exam possible  |

### Rules that are easy to miss

- Editing a published course creates a draft. Learners stay on the version they enrolled in, and new enrollments use the latest one.
- Completing any version of a course satisfies a prerequisite on it.
- Cycle checks consider the prerequisites of both the published version and the draft.
- Lessons can be completed in any order inside a module, but a module unlocks only when the previous ones are completed.
- A rejected exam attempt does not count towards the limit. After a pass, further attempts are rejected.
- The certificate is issued in the same transaction as the passing attempt.
- Reading someone else's draft or enrollment returns not found, so its existence stays hidden. Editing someone else's course returns `NotCourseAuthor`.

### Out of scope

User registration, several roles per user, exam questions, leaving a course, deleting a course.

## Invariants

A change that breaks one of these is wrong, even if the tests pass:

1. A published version never changes.
2. Prerequisites never form a cycle, even with simultaneous edits. An advisory lock in `catalog/repo.ts` guarantees it.
3. `CourseCompleted` is raised once per enrollment.
4. There is at most one certificate per learner and course version, and none without a completed course. The constraints on `certification.certificates` are the last protection.
5. Events are saved with `saveEvents`, in the same transaction as the state change.
6. Every event handler can receive the same event many times, late or out of order.
7. A context never reads the tables of another one, and imports it only through its `index.ts`.

## Structure

Each context in `src/contexts` has the same flat files. The table in `README.md` describes them.

- `domain.ts` and `types.ts` import no library. Zod, Kysely, Fastify and GraphQL stay in the adapters.
- Each context defines its own types, even for shared concepts such as `CourseId`.
- `src/shared` contains technical code only, never domain rules.
- `*.generated.ts` files are written by `npm run codegen`. Never edit them by hand.

## Common tasks

**Change the database:** add a new `NNNN_description.sql` in `database/migrations`. Never edit an existing migration: databases that already ran it would not change. Update the table types in `repo.ts` and the list in `tests/integration/application.test.ts`.

**Add an operation:** write the rule in `domain.ts`, the use case in `service.ts`, then expose it in both `routes.ts` and `schema.graphql` with `graphql.ts`. Run `npm run codegen`, and test it through both APIs.

**Add a domain error:** add it to the error types in `types.ts`. The compiler then asks for its HTTP status in `routes.ts`.

**Add an event:** define it in the `types.ts` of the context that raises it. In each consumer, parse the payload with a Zod schema, subscribe in `index.ts`, and call `markEventProcessed` in the transaction. Add fields to existing events, do not rename or remove them.

**Add a context:** follow the files of an existing one, wire it in `src/app/app.ts`, and add it to `codegen.ts`. If it raises events, add its schema to the event delivery too.

## Conventions

- Tests come with the change. Use Testcontainers, do not mock the database.
- Expected failures are returned as `Result`, not thrown.
- No comments, unless they explain something the code cannot show.
- `readonly` only on domain data: state, events and value objects.
- No enums, decorators or parameter properties: Node.js runs the files by stripping the types.
- Imports include the `.ts` extension.
- Commit messages in English, imperative, such as "Add login with one-hour access tokens".

## Ask first

- Adding a context, a dependency or an infrastructure component.
- Changing an event contract or an invariant above.
