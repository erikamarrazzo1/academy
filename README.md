# academy

An online learning platform (courses, enrollments, certificates) built as a Domain-Driven Design modular monolith in plain TypeScript.

Teachers create courses and publish them in versions, so an edit never affects learners who are already enrolled. A course can require other courses to be completed first. Learners enroll, complete lessons in order, take the exam and, if they pass, receive a certificate that anyone can verify.

## Technologies

🟢 **Node.js** 24\
🔷 **TypeScript** 7\
⚡ **Fastify** 5\
🧘 **GraphQL Yoga** 6\
🐘 **PostgreSQL** 17\
🔎 **Kysely**\
✅ **Zod** 4\
🔑 **jose** (JWT)\
📖 **Swagger UI**\
🧪 **Vitest**, **fast-check** and **Testcontainers**\
📐 **dependency-cruiser**\
🐳 **Docker Compose**

## Quick start

You only need Docker.

```bash
git clone https://github.com/erikamarrazzo1/academy.git
cd academy
docker compose up -d --build --wait api
```

Then try the API from the browser:

- REST, with Swagger UI: http://localhost:3000/docs
- GraphQL, with GraphiQL: http://localhost:3000/graphql

The start-up creates three test users, all with the password `academy-demo`:

| Email                        | Role      | Can                                           |
| ---------------------------- | --------- | --------------------------------------------- |
| `teacher@academy.test`       | `teacher` | Create and publish courses, grade their exams |
| `learner@academy.test`       | `learner` | Enroll, complete lessons, see their exams     |
| `other-learner@academy.test` | `learner` | The same                                      |

### A complete tour in Swagger UI

To log in, click **Authorize**, enter email and password under `basicAuth`, and run `POST /login`. Then click **Authorize** again and paste the `accessToken` under `bearerAuth`. It is valid for one hour.

1. Log in as `teacher@academy.test`.
2. Run `POST /courses` with the example body, and copy the `id` of the course.
3. Run `POST /courses/{id}/publish`, and copy the `id` of the lesson.
4. Log in as `learner@academy.test`, replacing the previous token.
5. Run `POST /enrollments` with the course `id`, and copy the `id` of the enrollment. Events reach the other contexts in about a second, so a course just published may not be found at the first try.
6. Run `POST /enrollments/{id}/lessons/{lessonId}/complete`. The course is now completed.
7. Log in again as `teacher@academy.test`: the exam is graded by the teacher who created the course.
8. Run `POST /certifications/{courseId}/{courseVersion}/attempts` with version `1` and the example body, and copy the `verificationCode`.
9. Run `GET /certificates/{verificationCode}`. It needs no token: anyone can verify a certificate.

`docker compose down` stops everything. Add `-v` to delete the data too.

## Architecture

One process and one database, split into three bounded contexts plus `identity`, which handles login. Each one owns its PostgreSQL schema and never reads the tables of another.

```mermaid
flowchart LR
  client([REST and GraphQL clients])

  subgraph academy [academy: one process]
    identity["<b>identity</b><br/>users, access tokens"]
    catalog["<b>catalog</b><br/>courses, versions,<br/>prerequisites, publishing"]
    enrollments["<b>enrollments</b><br/>enrollments, progress"]
    certification["<b>certification</b><br/>exam attempts, certificates"]
  end

  client -- login --> identity
  client --> catalog
  client --> enrollments
  client --> certification
  catalog -- CoursePublished --> enrollments
  catalog -- CoursePublished --> certification
  enrollments -- CourseCompleted --> certification
```

Inside a context, dependencies point inward:

```mermaid
flowchart LR
  subgraph adapters [Adapters]
    routes[routes.ts]
    graphql[graphql.ts]
    repo[repo.ts]
  end
  subgraph application [Application]
    service[service.ts]
  end
  subgraph core [Domain]
    domain[domain.ts]
    types[types.ts]
  end

  routes --> service
  graphql --> service
  service --> domain
  service --> types
  domain --> types
  repo -- implements the repo interface --> types
```

| File                                        | Role                                                               |
| ------------------------------------------- | ------------------------------------------------------------------ |
| `domain.ts`                                 | Aggregates and business rules. Pure TypeScript, no I/O             |
| `types.ts`                                  | Domain types, typed errors, interfaces of the repo and the service |
| `service.ts`                                | Use cases and transaction boundaries                               |
| `repo.ts`                                   | PostgreSQL persistence                                             |
| `routes.ts`, `graphql.ts`, `schema.graphql` | REST and GraphQL over the same service                             |
| `schemas.ts`                                | Zod schemas: they validate input and generate the OpenAPI docs     |
| `security.ts`                               | Password hashing and tokens, only in `identity`                    |
| `index.ts`                                  | Public API of the context: a factory that wires it                 |

`src/app/app.ts` wires the contexts together by hand. `src/shared` holds the technical code they have in common.

`npm run arch` checks these rules with dependency-cruiser: the domain imports no library, contexts meet only through `index.ts`, and the HTTP, GraphQL and database libraries stay in the adapters.

### Authentication

`POST /login` checks email and password and returns a signed JWT with the user id and role. The other requests send it as a `Bearer` token, over REST or GraphQL. The server verifies it once, before any route.

Each operation requires one role, `teacher` or `learner`. Ownership is checked inside the contexts: teachers edit and grade only the courses they created, and learners see only their own enrollments and exams. Published courses and certificates are public.

### How events travel

1. A context saves its aggregate and the event in the same transaction, the event in its `outbox` table.
2. Every second, pending events are delivered to the contexts that subscribe to them.
3. The consumer stores the event id with its own changes, so a repeated delivery has no effect.

Delivery is at least once and in no guaranteed order. `certification` accepts a completion before the course it refers to, and allows the exam once it knows both.

## Use cases

**UC1. A teacher creates and publishes a course.** Prerequisite cycles and incomplete courses are rejected. A published version never changes: an edit starts a new draft, and existing enrollments keep their version.

**UC2. A learner enrolls and progresses.** Prerequisites must be completed first, and modules unlock in order. Completing a lesson twice changes nothing, and `CourseCompleted` is raised exactly once.

**UC3. Exam and certification.** The exam requires a completed course and has a limited number of attempts, graded by the teacher who created the course. Passing it issues one immutable certificate per learner and course version, with a public verification code.

|     | REST                                                     | GraphQL             |
| --- | -------------------------------------------------------- | ------------------- |
|     | `POST /login`                                            |                     |
| UC1 | `POST /courses`                                          | `createCourse`      |
|     | `GET /courses/:id`                                       | `course`            |
|     | `PUT /courses/:id`                                       | `editCourse`        |
|     | `POST /courses/:id/publish`                              | `publishCourse`     |
| UC2 | `POST /enrollments`                                      | `enroll`            |
|     | `GET /enrollments/:id`                                   | `enrollment`        |
|     | `POST /enrollments/:id/lessons/:lessonId/complete`       | `completeLesson`    |
| UC3 | `POST /certifications/:courseId/:courseVersion/attempts` | `recordExamAttempt` |
|     | `GET /certifications/:courseId/:courseVersion`           | `certification`     |
|     | `GET /certificates/:verificationCode`                    | `certificate`       |

## Development

You need Node.js 24, which runs the TypeScript files directly: there is no build step.

```bash
npm ci
npm run lint
npm run typecheck
npm run arch
npm test
```

`npm run codegen` regenerates the resolver types after a change to a `.graphql` file.

## Testing

- **Unit tests** cover the aggregates, with no mocks and no database.
- **Property-based tests** (fast-check) try random prerequisite graphs, lesson orders and exam scores against the invariants.
- **Integration tests** run on a real PostgreSQL through Testcontainers. They cover duplicate and out-of-order events, failing handlers and simultaneous requests.
- **API tests** go through every use case over both REST and GraphQL, and cover login, expired tokens and forged tokens.

`npm run test:unit` takes about a second. `npm run test:integration` needs Docker running.

## Design decisions and trade-offs

| Decision                                                                            | What it costs                                         |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [Modular monolith](docs/adr/0001-modular-monolith.md)                               | Contexts scale and deploy together                    |
| [No framework, manual dependency injection](docs/adr/0002-no-framework.md)          | Wiring is written by hand                             |
| [Contexts keep local copies of what they need](docs/adr/0003-context-boundaries.md) | Duplicated data, consistent only after about a second |
| [Immutable course versions](docs/adr/0004-course-versioning.md)                     | Learners stay on the version they enrolled in         |
| [Transactional outbox with polling](docs/adr/0005-events-and-outbox.md)             | Handlers must be idempotent and ignore order          |
| [Kysely and plain SQL migrations](docs/adr/0006-persistence.md)                     | Table types are written by hand                       |
| [Basic login and one-hour JWT](docs/adr/0007-authentication.md)                     | A token cannot be revoked before it expires           |

The exam is simplified: the teacher sends a score from 0 to 100, because questions and grading would add little to the model.

## What I would do in production

- **Identity.** Use an identity provider with OpenID Connect, refresh tokens and revocation. Add HTTPS, a limit on login attempts, and a signing secret kept in a secret manager.
- **Failing events.** An event that always fails is retried forever. I would add backoff, a dead-letter table and an alert.
- **New consumers.** A new context misses the events delivered before it existed. I would track delivery per consumer and support replay.
- **Outbox growth.** Delete or archive delivered events and old processed ids.
- **Observability.** Add traces that follow an event from one context to the next, and metrics on outbox lag and handler failures.
- **Moving a context to its own service.** Contexts run in one process today. If one had to scale or be released on its own, I would start with `certification`, because no other context depends on it. It would take its schema and API with it, and receive events through a message broker instead of the in-process delivery.
- **Event contracts.** Once contexts deploy separately, events need explicit versions and compatibility checks.
- **Continuous integration.** Run lint, type-check, architecture rules and tests on every push.
