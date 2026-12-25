import { randomUUID } from 'node:crypto';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '../../database/migrate.ts';
import { type Application, createApplication } from '../../src/app/app.ts';
import { createTokenIssuer } from '../../src/contexts/identity/security.ts';
import type { Role, UserId } from '../../src/shared/types.ts';

const jwtSecret = 'a-secret-of-at-least-32-characters';
const tokens = createTokenIssuer(jwtSecret);

const author = randomUUID();
const learner = randomUUID();
const otherAuthor = randomUUID();
const otherLearner = randomUUID();

const roles = new Map<string, Role>([
  [author, 'teacher'],
  [otherAuthor, 'teacher'],
  [learner, 'learner'],
  [otherLearner, 'learner'],
]);

const courseInput = (overrides: object = {}) => ({
  title: 'Domain-Driven Design',
  modules: [{ title: 'Strategic design', lessons: [{ title: 'Bounded contexts' }] }],
  exam: { passingScore: 70, maxAttempts: 3 },
  ...overrides,
});

describe('API', () => {
  let postgres: StartedPostgreSqlContainer;
  let app: Application;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:17-alpine').start();
    await migrate(postgres.getConnectionUri());
    app = createApplication({ databaseUrl: postgres.getConnectionUri(), jwtSecret });
  });

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
  });

  async function headersOf(userId: string | null): Promise<Record<string, string>> {
    if (!userId) {
      return {};
    }
    const { value } = await tokens.issue(
      { id: userId as UserId, role: roles.get(userId.toLowerCase()) as Role },
      new Date(),
    );
    return { authorization: `Bearer ${value}` };
  }

  async function rest(
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    { userId = author, body }: { userId?: string | null; body?: object } = {},
  ) {
    const response = await app.http.inject({
      method,
      url,
      headers: await headersOf(userId),
      ...(body ? { payload: body } : {}),
    });
    return { status: response.statusCode, body: response.json() };
  }

  async function graphql(query: string, variables: object = {}, userId: string | null = author) {
    const response = await app.http.inject({
      method: 'POST',
      url: '/graphql',
      headers: await headersOf(userId),
      payload: { query, variables },
    });
    return response.json();
  }

  it('documents the REST API', async () => {
    const { status, body } = await rest('GET', '/docs/json', { userId: null });
    expect(status).toBe(200);
    expect(Object.keys(body.paths)).toEqual([
      '/login',
      '/courses',
      '/courses/{id}',
      '/courses/{id}/publish',
      '/enrollments',
      '/enrollments/{id}',
      '/enrollments/{id}/lessons/{lessonId}/complete',
      '/certifications/{courseId}/{courseVersion}',
      '/certifications/{courseId}/{courseVersion}/attempts',
      '/certificates/{verificationCode}',
    ]);
  });

  describe('UC1 over REST', () => {
    const create = async (overrides?: object) =>
      (await rest('POST', '/courses', { body: courseInput(overrides) })).body;

    it('creates, publishes and revises a course', async () => {
      const created = await rest('POST', '/courses', { body: courseInput() });
      expect(created).toMatchObject({
        status: 201,
        body: { authorId: author, published: null, draft: { number: 1, publishedAt: null } },
      });
      const url = `/courses/${created.body.id}`;

      expect(await rest('POST', `${url}/publish`)).toMatchObject({
        status: 200,
        body: { published: { number: 1, title: 'Domain-Driven Design' }, draft: null },
      });

      const body = courseInput({ title: 'Second edition' });
      expect(await rest('PUT', url, { body })).toMatchObject({
        status: 200,
        body: { published: { title: 'Domain-Driven Design' }, draft: { number: 2 } },
      });
      expect((await rest('GET', url)).body.draft.title).toBe('Second edition');
      expect((await rest('GET', url, { userId: null })).body).toMatchObject({
        published: { number: 1 },
        draft: null,
      });
    });

    it('rejects a prerequisite cycle and an incomplete course', async () => {
      const a = await create();
      const b = await create({ prerequisites: [a.id], exam: null });

      const body = courseInput({ prerequisites: [b.id] });
      expect(await rest('PUT', `/courses/${a.id}`, { body })).toEqual({
        status: 409,
        body: { error: { type: 'PrerequisiteCycle', path: [a.id, b.id, a.id] } },
      });
      expect(await rest('POST', `/courses/${b.id}/publish`)).toEqual({
        status: 422,
        body: { error: { type: 'IncompleteCourse', missing: [{ part: 'exam' }] } },
      });
    });

    it('protects drafts and requires a user to write', async () => {
      const { id } = await create();
      const body = courseInput();

      expect((await rest('GET', `/courses/${id}`, { userId: otherAuthor })).status).toBe(404);
      expect((await rest('PUT', `/courses/${id}`, { userId: otherAuthor, body })).status).toBe(403);
      expect((await rest('POST', '/courses', { userId: null, body })).status).toBe(401);
    });

    it('recognises ids whatever their case', async () => {
      const { id } = await create();
      const publish = await rest('POST', `/courses/${id.toUpperCase()}/publish`, {
        userId: author.toUpperCase(),
      });
      expect(publish.status).toBe(200);
    });

    it('explains malformed requests', async () => {
      expect(await rest('POST', '/courses', { body: { title: 42 } })).toMatchObject({
        status: 400,
        body: { error: { type: 'InvalidRequest', issues: [{ path: ['title'] }] } },
      });
      expect((await rest('GET', '/courses/not-a-uuid')).status).toBe(400);
    });
  });

  describe('UC1 over GraphQL', () => {
    const createCourse = `mutation ($input: CourseInput!) {
      createCourse(input: $input) { id draft { modules { id lessons { id } } } }
    }`;
    const editCourse = `mutation ($id: ID!, $input: CourseInput!) {
      editCourse(id: $id, input: $input) {
        published { number title }
        draft { number title modules { id } }
      }
    }`;
    const publishCourse = `mutation ($id: ID!) {
      publishCourse(id: $id) { published { number publishedAt } draft { number } }
    }`;
    const course = `query ($id: ID!) { course(id: $id) { published { title } draft { title } } }`;

    const create = async (overrides?: object) =>
      (await graphql(createCourse, { input: courseInput(overrides) })).data.createCourse;

    it('creates, publishes and revises a course', async () => {
      const { id, draft } = await create();
      expect(await graphql(course, { id }, otherAuthor)).toEqual({ data: { course: null } });

      expect(await graphql(publishCourse, { id })).toEqual({
        data: {
          publishCourse: { published: { number: 1, publishedAt: expect.any(String) }, draft: null },
        },
      });

      const modules = [{ id: draft.modules[0].id, title: 'Renamed', lessons: null }];
      const input = courseInput({ title: 'Second edition', modules });
      expect(await graphql(editCourse, { id, input })).toEqual({
        data: {
          editCourse: {
            published: { number: 1, title: 'Domain-Driven Design' },
            draft: { number: 2, title: 'Second edition', modules: [{ id: draft.modules[0].id }] },
          },
        },
      });
      expect(await graphql(course, { id }, null)).toEqual({
        data: { course: { published: { title: 'Domain-Driven Design' }, draft: null } },
      });
    });

    it('reports domain errors with their code and details', async () => {
      const a = await create();
      const b = await create({ prerequisites: [a.id], exam: null });

      const input = courseInput({ prerequisites: [b.id] });
      expect(await graphql(editCourse, { id: a.id, input })).toMatchObject({
        errors: [{ extensions: { code: 'PrerequisiteCycle', path: [a.id, b.id, a.id] } }],
      });
      expect(await graphql(publishCourse, { id: b.id })).toMatchObject({
        errors: [{ extensions: { code: 'IncompleteCourse', missing: [{ part: 'exam' }] } }],
      });
      expect(await graphql(publishCourse, { id: a.id }, otherAuthor)).toMatchObject({
        errors: [{ extensions: { code: 'NotCourseAuthor' } }],
      });
    });

    it('requires a user and well-formed ids', async () => {
      expect(await graphql(createCourse, { input: courseInput() }, null)).toMatchObject({
        errors: [{ extensions: { code: 'Unauthenticated' } }],
      });
      expect(await graphql(publishCourse, { id: 'not-a-uuid' })).toMatchObject({
        errors: [{ extensions: { code: 'InvalidRequest', issues: [{ path: ['id'] }] } }],
      });
    });
  });

  async function publishCourse(prerequisites: string[] = []) {
    const body = courseInput({
      modules: [
        { title: 'Strategic design', lessons: [{ title: 'Bounded contexts' }] },
        { title: 'Tactical design', lessons: [{ title: 'Aggregates' }] },
      ],
      prerequisites,
    });
    const { id } = (await rest('POST', '/courses', { body })).body;
    const { published } = (await rest('POST', `/courses/${id}/publish`)).body;
    await app.events.deliverPending();
    const [first, second] = published.modules;
    return {
      id,
      modules: [first.id, second.id],
      lessons: [first.lessons[0].id, second.lessons[0].id],
    };
  }

  describe('UC2 over REST', () => {
    const enroll = (courseId: string, userId: string | null = learner) =>
      rest('POST', '/enrollments', { userId, body: { courseId } });

    const complete = (enrollmentId: string, lessonId: string, userId = learner) =>
      rest('POST', `/enrollments/${enrollmentId}/lessons/${lessonId}/complete`, { userId });

    it('enrolls and completes the modules in order', async () => {
      const course = await publishCourse();
      const [first, second] = course.lessons;

      const enrolled = await enroll(course.id);
      expect(enrolled).toEqual({
        status: 201,
        body: {
          id: expect.any(String),
          learnerId: learner,
          courseId: course.id,
          courseVersion: 1,
          completedAt: null,
          modules: [
            { id: course.modules[0], lessons: [{ id: first, completed: false }] },
            { id: course.modules[1], lessons: [{ id: second, completed: false }] },
          ],
        },
      });
      const { id } = enrolled.body;

      expect(await complete(id, second)).toEqual({
        status: 409,
        body: { error: { type: 'ModuleLocked', blockedBy: course.modules[0] } },
      });
      expect(await complete(id, first)).toMatchObject({
        status: 200,
        body: {
          completedAt: null,
          modules: [{ lessons: [{ completed: true }] }, { lessons: [{ completed: false }] }],
        },
      });
      const completed = await complete(id, second);
      expect(completed).toMatchObject({
        status: 200,
        body: { completedAt: expect.any(String) },
      });
      expect(await complete(id, second)).toEqual(completed);
      expect(await rest('GET', `/enrollments/${id}`, { userId: learner })).toEqual(completed);
    });

    it('requires completed prerequisites and allows one enrollment per version', async () => {
      const basics = await publishCourse();
      const advanced = await publishCourse([basics.id]);

      expect(await enroll(advanced.id)).toEqual({
        status: 409,
        body: { error: { type: 'PrerequisitesNotCompleted', missing: [basics.id] } },
      });

      const { id } = (await enroll(basics.id)).body;
      for (const lesson of basics.lessons) {
        await complete(id, lesson);
      }
      expect((await enroll(advanced.id)).status).toBe(201);
      expect(await enroll(advanced.id)).toEqual({
        status: 409,
        body: { error: { type: 'AlreadyEnrolled' } },
      });
    });

    it('shows an enrollment only to its learner', async () => {
      const course = await publishCourse();
      const { id } = (await enroll(course.id)).body;

      expect((await rest('GET', `/enrollments/${id}`, { userId: otherLearner })).status).toBe(404);
      expect((await rest('GET', `/enrollments/${id}`, { userId: null })).status).toBe(401);
      expect((await complete(id, course.lessons[0], otherLearner)).status).toBe(404);
    });

    it('rejects unknown courses and lessons, missing users and malformed ids', async () => {
      const course = await publishCourse();
      const { id } = (await enroll(course.id)).body;

      expect((await enroll(randomUUID())).body.error.type).toBe('CourseNotFound');
      expect((await complete(id, randomUUID())).body.error.type).toBe('LessonNotFound');
      expect((await enroll(course.id, null)).status).toBe(401);
      expect((await enroll('not-a-uuid')).status).toBe(400);
    });
  });

  describe('UC2 over GraphQL', () => {
    const fields = `{
      id courseId courseVersion completedAt modules { id lessons { id completed } }
    }`;
    const enroll = `mutation ($courseId: ID!) { enroll(courseId: $courseId) ${fields} }`;
    const completeLesson = `mutation ($id: ID!, $lessonId: ID!) {
      completeLesson(id: $id, lessonId: $lessonId) ${fields}
    }`;
    const enrollment = `query ($id: ID!) { enrollment(id: $id) ${fields} }`;

    it('enrolls and completes a course, visible only to its learner', async () => {
      const course = await publishCourse();
      const enrolled = await graphql(enroll, { courseId: course.id }, learner);
      expect(enrolled).toMatchObject({
        data: { enroll: { courseId: course.id, courseVersion: 1, completedAt: null } },
      });
      const { id } = enrolled.data.enroll;

      await graphql(completeLesson, { id, lessonId: course.lessons[0] }, learner);
      const completed = await graphql(completeLesson, { id, lessonId: course.lessons[1] }, learner);
      expect(completed).toMatchObject({
        data: {
          completeLesson: {
            completedAt: expect.any(String),
            modules: [{ lessons: [{ completed: true }] }, { lessons: [{ completed: true }] }],
          },
        },
      });

      expect(await graphql(enrollment, { id }, learner)).toEqual({
        data: { enrollment: completed.data.completeLesson },
      });
      expect(await graphql(enrollment, { id }, otherLearner)).toEqual({
        data: { enrollment: null },
      });
    });

    it('reports domain errors with their code and details', async () => {
      const basics = await publishCourse();
      const advanced = await publishCourse([basics.id]);

      expect(await graphql(enroll, { courseId: advanced.id }, learner)).toMatchObject({
        errors: [{ extensions: { code: 'PrerequisitesNotCompleted', missing: [basics.id] } }],
      });

      const { id } = (await graphql(enroll, { courseId: basics.id }, learner)).data.enroll;
      expect(
        await graphql(completeLesson, { id, lessonId: basics.lessons[1] }, learner),
      ).toMatchObject({
        errors: [{ extensions: { code: 'ModuleLocked', blockedBy: basics.modules[0] } }],
      });
      expect(await graphql(enroll, { courseId: basics.id }, null)).toMatchObject({
        errors: [{ extensions: { code: 'Unauthenticated' } }],
      });
    });
  });

  async function completeCourse() {
    const course = await publishCourse();
    const body = { courseId: course.id };
    const { id } = (await rest('POST', '/enrollments', { userId: learner, body })).body;
    for (const lesson of course.lessons) {
      await rest('POST', `/enrollments/${id}/lessons/${lesson}/complete`, { userId: learner });
    }
    await app.events.deliverPending();
    return course.id;
  }

  describe('UC3 over REST', () => {
    const takeExam = (courseId: string, score: unknown, userId: string | null = author) =>
      rest('POST', `/certifications/${courseId}/1/attempts`, {
        userId,
        body: { learnerId: learner, score },
      });

    it('issues a certificate that anyone can verify', async () => {
      const courseId = await completeCourse();

      expect(await takeExam(courseId, 69)).toMatchObject({
        status: 201,
        body: { attempts: [{ number: 1, score: 69, passed: false }], certificate: null },
      });
      const passed = await takeExam(courseId, 70);
      const certificate = {
        verificationCode: expect.any(String),
        learnerId: learner,
        courseId,
        courseVersion: 1,
        courseTitle: 'Domain-Driven Design',
        issuedAt: expect.any(String),
      };
      expect(passed).toEqual({
        status: 201,
        body: {
          learnerId: learner,
          courseId,
          courseVersion: 1,
          passingScore: 70,
          maxAttempts: 3,
          courseCompletedAt: expect.any(String),
          attempts: [
            { number: 1, score: 69, passed: false, takenAt: expect.any(String) },
            { number: 2, score: 70, passed: true, takenAt: expect.any(String) },
          ],
          certificate,
        },
      });
      expect(await rest('GET', `/certifications/${courseId}/1`, { userId: learner })).toEqual({
        status: 200,
        body: passed.body,
      });

      const { verificationCode } = passed.body.certificate;
      expect(await rest('GET', `/certificates/${verificationCode}`, { userId: null })).toEqual({
        status: 200,
        body: passed.body.certificate,
      });
      expect((await takeExam(courseId, 100)).body.error.type).toBe('ExamAlreadyPassed');
    });

    it('rejects the exam before completion and beyond the allowed attempts', async () => {
      const notCompleted = await publishCourse();
      expect(await takeExam(notCompleted.id, 100)).toEqual({
        status: 409,
        body: { error: { type: 'CourseNotCompleted' } },
      });

      const courseId = await completeCourse();
      for (const score of [0, 0, 0]) {
        await takeExam(courseId, score);
      }
      expect(await takeExam(courseId, 100)).toEqual({
        status: 409,
        body: { error: { type: 'NoAttemptsLeft', maxAttempts: 3 } },
      });
    });

    it('lets only the author of the course record results', async () => {
      const courseId = await completeCourse();
      expect(await takeExam(courseId, 100, otherAuthor)).toEqual({
        status: 403,
        body: { error: { type: 'NotCourseAuthor' } },
      });
      expect((await takeExam(courseId, 100, learner)).body.error.type).toBe('Forbidden');
    });

    it('keeps the progress of each learner separate', async () => {
      const courseId = await completeCourse();
      await takeExam(courseId, 100);

      expect(
        await rest('GET', `/certifications/${courseId}/1`, { userId: otherLearner }),
      ).toMatchObject({
        body: { learnerId: otherLearner, courseCompletedAt: null, attempts: [], certificate: null },
      });
    });

    it('rejects unknown resources, invalid input and missing users', async () => {
      const courseId = await completeCourse();
      const get = (url: string) => rest('GET', url, { userId: learner });

      expect((await takeExam(randomUUID(), 100)).status).toBe(404);
      expect((await get(`/certificates/${randomUUID()}`)).status).toBe(404);
      expect((await get('/certificates/not-a-code')).status).toBe(400);
      expect((await get(`/certifications/${courseId}/0`)).status).toBe(400);
      expect((await get(`/certifications/${courseId}/99999999999`)).status).toBe(400);
      expect((await takeExam(courseId, '100')).status).toBe(400);
      expect((await takeExam(courseId, 101)).status).toBe(422);
      expect((await takeExam(courseId, 100, null)).status).toBe(401);
    });
  });

  describe('UC3 over GraphQL', () => {
    const fields = `{
      courseCompletedAt attempts { number passed }
      certificate { verificationCode learnerId courseTitle issuedAt }
    }`;
    const takeExam = `mutation ($learnerId: ID!, $courseId: ID!, $score: Int!) {
      recordExamAttempt(
        learnerId: $learnerId, courseId: $courseId, courseVersion: 1, score: $score
      ) ${fields}
    }`;
    const certification = `query ($courseId: ID!) {
      certification(courseId: $courseId, courseVersion: 1) ${fields}
    }`;
    const certificate = `query ($code: ID!) {
      certificate(verificationCode: $code) { verificationCode learnerId courseTitle issuedAt }
    }`;

    it('issues a certificate that anyone can verify', async () => {
      const courseId = await completeCourse();
      const passed = await graphql(takeExam, { learnerId: learner, courseId, score: 70 }, author);
      expect(passed).toMatchObject({
        data: {
          recordExamAttempt: {
            attempts: [{ number: 1, passed: true }],
            certificate: { learnerId: learner, courseTitle: 'Domain-Driven Design' },
          },
        },
      });
      expect(await graphql(certification, { courseId }, learner)).toEqual({
        data: { certification: passed.data.recordExamAttempt },
      });

      const code = passed.data.recordExamAttempt.certificate.verificationCode;
      expect(await graphql(certificate, { code }, null)).toEqual({
        data: { certificate: passed.data.recordExamAttempt.certificate },
      });
      expect(await graphql(certificate, { code: randomUUID() }, null)).toEqual({
        data: { certificate: null },
      });
    });

    it('reports domain errors with their code and details', async () => {
      const { id } = await publishCourse();
      expect(
        await graphql(takeExam, { learnerId: learner, courseId: id, score: 100 }, author),
      ).toMatchObject({
        errors: [{ extensions: { code: 'CourseNotCompleted' } }],
      });

      const courseId = await completeCourse();
      for (const score of [0, 0, 0]) {
        await graphql(takeExam, { learnerId: learner, courseId, score }, author);
      }
      expect(
        await graphql(takeExam, { learnerId: learner, courseId, score: 100 }, author),
      ).toMatchObject({
        errors: [{ extensions: { code: 'NoAttemptsLeft', maxAttempts: 3 } }],
      });
      expect(
        await graphql(takeExam, { learnerId: learner, courseId, score: 100 }, null),
      ).toMatchObject({
        errors: [{ extensions: { code: 'Unauthenticated' } }],
      });
    });
  });

  describe('roles', () => {
    const id = randomUUID();
    const enrollment = { courseId: id };
    const attempt = { learnerId: learner, score: 100 };

    it.each([
      ['a learner', 'create a course', learner, '/courses', courseInput()],
      ['a learner', 'publish a course', learner, `/courses/${id}/publish`, undefined],
      ['a teacher', 'enroll', author, '/enrollments', enrollment],
      ['a learner', 'record an exam', learner, `/certifications/${id}/1/attempts`, attempt],
    ])('do not let %s %s over REST', async (_who, _what, userId, url, body) => {
      expect(await rest('POST', url, { userId, ...(body ? { body } : {}) })).toMatchObject({
        status: 403,
        body: { error: { type: 'Forbidden' } },
      });
    });

    it.each([
      ['a learner', 'create a course', learner, 'createCourse(input: { title: "DDD" }) { id }'],
      ['a teacher', 'enroll', author, `enroll(courseId: "${id}") { id }`],
      [
        'a learner',
        'record an exam',
        learner,
        `recordExamAttempt(learnerId: "${learner}", courseId: "${id}", courseVersion: 1, score: 100) { courseId }`,
      ],
    ])('do not let %s %s over GraphQL', async (_who, _what, userId, mutation) => {
      expect(await graphql(`mutation { ${mutation} }`, {}, userId)).toMatchObject({
        errors: [{ extensions: { code: 'Forbidden' } }],
      });
    });
  });
});
