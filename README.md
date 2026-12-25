# academy

An online learning platform (courses, enrollments, certificates) built as a Domain-Driven Design modular monolith in plain TypeScript.

Authors create courses and publish them in versions, so an edit never affects learners who are already enrolled. A course can require other courses to be completed first. Learners enroll, complete lessons in order, take the exam and receive a certificate that anyone can verify.

## Technologies

🟢 **Node.js** 24\
🔷 **TypeScript** 7\
⚡ **Fastify** 5\
🧘 **GraphQL Yoga** 6\
🐘 **PostgreSQL** 17\
🔎 **Kysely**\
✅ **Zod** 4\
🔑 **jose** (JWT)\
🧪 **Vitest**, **fast-check** and **Testcontainers**\
📐 **dependency-cruiser**\
🐳 **Docker Compose**

## Quick start

You need Docker, `curl` and `jq`.

```bash
docker compose up --build --wait api
```

The REST API is on `http://localhost:3000`, GraphiQL on `http://localhost:3000/graphql`.

The start-up creates three test users, all with the password `academy-demo`: `author@academy.test`, `learner@academy.test` and `other-learner@academy.test`.

Log in with HTTP Basic authentication to get an access token, valid for one hour:

```bash
API=http://localhost:3000
AUTHOR=$(curl -s -X POST -u author@academy.test:academy-demo $API/login | jq -r .accessToken)
LEARNER=$(curl -s -X POST -u learner@academy.test:academy-demo $API/login | jq -r .accessToken)
```

Create and publish a course as the author:

```bash
COURSE=$(curl -s $API/courses -H "authorization: Bearer $AUTHOR" -H 'content-type: application/json' -d '{
  "title": "Domain-Driven Design",
  "modules": [{ "title": "Strategic design", "lessons": [{ "title": "Bounded contexts" }] }],
  "exam": { "passingScore": 70, "maxAttempts": 3 }
}' | jq -r .id)

LESSON=$(curl -s -X POST $API/courses/$COURSE/publish -H "authorization: Bearer $AUTHOR" \
  | jq -r '.published.modules[0].lessons[0].id')
```

Contexts talk through events delivered every second, so wait a moment before enrolling as the learner:

```bash
sleep 2
ENROLLMENT=$(curl -s $API/enrollments -H "authorization: Bearer $LEARNER" -H 'content-type: application/json' \
  -d "{ \"courseId\": \"$COURSE\" }" | jq -r .id)

curl -s -X POST $API/enrollments/$ENROLLMENT/lessons/$LESSON/complete -H "authorization: Bearer $LEARNER" | jq
```

Take the exam, then verify the certificate without a token:

```bash
sleep 2
CODE=$(curl -s $API/certifications/$COURSE/1/attempts -H "authorization: Bearer $LEARNER" \
  -H 'content-type: application/json' -d '{ "score": 85 }' | jq -r .certificate.verificationCode)

curl -s $API/certificates/$CODE | jq
```

The same verification over GraphQL:

```bash
curl -s $API/graphql -H 'content-type: application/json' \
  -d "{ \"query\": \"{ certificate(verificationCode: \\\"$CODE\\\") { courseTitle issuedAt } }\" }" | jq
```

`docker compose down` stops everything, and `docker compose down -v` also deletes the data.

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
| `schemas.ts`                                | Zod validation of requests and incoming events                     |
| `security.ts`                               | Password hashing and tokens, only in `identity`                    |
| `index.ts`                                  | Public API of the context: a factory that wires it                 |

`src/app/app.ts` wires the contexts together by hand. `src/shared` holds the technical code they have in common.

`npm run arch` checks these rules with dependency-cruiser: the domain imports no library, contexts meet only through `index.ts`, and the HTTP, GraphQL and database libraries stay in the adapters.

### Authentication

`POST /login` checks email and password and returns a signed JWT with the user id. The other requests send it as a `Bearer` token, over REST or GraphQL. The server verifies it once, before any route, and the contexts only receive the user id.

Permissions are business rules, so they live in the contexts: only its author can edit a course, and learners see only their own enrollments and exams. Published courses and certificates are public.

### How events travel

1. A context saves its aggregate and the event in the same transaction, the event in its `outbox` table.
2. Every second, pending events are delivered to the contexts that subscribe to them.
3. The consumer stores the event id with its own changes, so a repeated delivery has no effect.

Delivery is at least once and in no guaranteed order. `certification` accepts a completion before the course it refers to, and allows the exam once it knows both.

## Use cases

**UC1. An author creates and publishes a course.** Prerequisite cycles and incomplete courses are rejected. A published version never changes: an edit starts a new draft, and existing enrollments keep their version.

**UC2. A learner enrolls and progresses.** Prerequisites must be completed first, and modules unlock in order. Completing a lesson twice changes nothing, and `CourseCompleted` is raised exactly once.

**UC3. Exam and certification.** The exam requires a completed course and has a limited number of attempts. Passing it issues one immutable certificate per learner and course version, with a public verification code.

|     | REST                                                     | GraphQL          |
| --- | -------------------------------------------------------- | ---------------- |
|     | `POST /login`                                            |                  |
| UC1 | `POST /courses`                                          | `createCourse`   |
|     | `GET /courses/:id`                                       | `course`         |
|     | `PUT /courses/:id`                                       | `editCourse`     |
|     | `POST /courses/:id/publish`                              | `publishCourse`  |
| UC2 | `POST /enrollments`                                      | `enroll`         |
|     | `GET /enrollments/:id`                                   | `enrollment`     |
|     | `POST /enrollments/:id/lessons/:lessonId/complete`       | `completeLesson` |
| UC3 | `POST /certifications/:courseId/:courseVersion/attempts` | `takeExam`       |
|     | `GET /certifications/:courseId/:courseVersion`           | `certification`  |
|     | `GET /certificates/:verificationCode`                    | `certificate`    |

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

The exam is simplified: the caller sends a score from 0 to 100, because questions and grading would add little to the model.

## What I would do in production

- **Identity.** Use an identity provider with OpenID Connect, refresh tokens and revocation. Add HTTPS, a limit on login attempts, and a signing secret kept in a secret manager.
- **Roles.** Any user can create courses today. Separate authors from learners, and accept exam scores only from a trusted grading service.
- **Failing events.** An event that always fails is retried forever. I would add backoff, a dead-letter table and an alert.
- **New consumers.** A new context misses the events delivered before it existed. I would track delivery per consumer and support replay.
- **Outbox growth.** Delete or archive delivered events and old processed ids.
- **Observability.** Add traces that follow an event from one context to the next, and metrics on outbox lag and handler failures.
- **Extracting a context.** `certification` is the best candidate: it only consumes events. Its schema and API would move with it, and a message broker would replace the in-process delivery.
- **Event contracts.** Once contexts deploy separately, events need explicit versions and compatibility checks.
- **Continuous integration.** Run lint, type-check, architecture rules and tests on every push.
