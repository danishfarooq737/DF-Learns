import { expect, test } from '@playwright/test';
import {
  API_BASE,
  SEED_ADMIN,
  SEED_INSTRUCTOR,
  STRONG_PASSWORD,
  apiLogin,
  apiRegister,
  authHeaders,
} from './helpers';

/**
 * Negative E2E tests (brief §9). These run over real HTTP against the
 * real backend + real mongod + seeded data — no mocks of the app's own
 * API. Setup builds a published course with a published one-question
 * quiz through the API (the same endpoints the UI uses), enrolls
 * student A, and starts + submits an attempt as A; the tests then
 * prove the authorization boundaries hold for student B and for
 * unauthenticated callers.
 */
test.describe('authorization boundaries (negative tests)', () => {
  let studentAToken = '';
  let studentBToken = '';
  let attemptId = '';
  let certificateId = '';
  let courseId = '';
  let quizId = '';

  test.beforeAll(async ({ request }) => {
    const runId = Date.now().toString(36);
    const instructorToken = await apiLogin(request, SEED_INSTRUCTOR.email, SEED_INSTRUCTOR.password);
    const adminToken = await apiLogin(request, SEED_ADMIN.email, SEED_ADMIN.password);

    const studentAEmail = `neg-a-${runId}@example.com`;
    const studentBEmail = `neg-b-${runId}@example.com`;
    await apiRegister(request, 'Negative A', studentAEmail);
    await apiRegister(request, 'Negative B', studentBEmail);
    studentAToken = await apiLogin(request, studentAEmail, STRONG_PASSWORD);
    studentBToken = await apiLogin(request, studentBEmail, STRONG_PASSWORD);

    // Category for the course.
    const categoriesResponse = await request.get(`${API_BASE}/api/v1/categories`);
    expect(categoriesResponse.ok()).toBeTruthy();
    const categoriesBody = (await categoriesResponse.json()) as {
      data: { categories: { id: string }[] };
    };
    const categoryId = categoriesBody.data.categories[0]?.id as string;

    // Published course with two text lessons.
    const courseResponse = await request.post(`${API_BASE}/api/v1/courses`, {
      headers: authHeaders(instructorToken),
      data: {
        title: 'Negative Tests Course',
        description: 'A course built by the negative E2E suite.',
        difficulty: 'beginner',
        language: 'en',
        learningObjectives: ['Test boundaries'],
        prerequisites: [],
        tags: [],
        price: 0,
        categoryId,
      },
    });
    expect(courseResponse.status()).toBe(201);
    courseId = ((await courseResponse.json()) as { data: { course: { id: string } } }).data.course
      .id;

    const sectionResponse = await request.post(`${API_BASE}/api/v1/courses/${courseId}/sections`, {
      headers: authHeaders(instructorToken),
      data: { title: 'Section One' },
    });
    expect(sectionResponse.status()).toBe(201);
    const sectionId = ((await sectionResponse.json()) as { data: { section: { id: string } } })
      .data.section.id;

    const lessonIds: string[] = [];
    for (const lesson of [
      { title: 'Lesson One', content: 'First lesson.' },
      { title: 'Lesson Two', content: 'Second lesson.' },
    ]) {
      const lessonResponse = await request.post(
        `${API_BASE}/api/v1/sections/${sectionId}/lessons`,
        {
          headers: authHeaders(instructorToken),
          data: { ...lesson, type: 'text', durationSeconds: 60 },
        },
      );
      expect(lessonResponse.status()).toBe(201);
      lessonIds.push(
        ((await lessonResponse.json()) as { data: { lesson: { id: string } } }).data.lesson.id,
      );
    }

    for (const [path, token] of [
      ['submit', instructorToken],
      ['approve', adminToken],
      ['publish', instructorToken],
    ] as const) {
      const transition = await request.post(`${API_BASE}/api/v1/courses/${courseId}/${path}`, {
        headers: authHeaders(token),
      });
      expect(transition.status()).toBe(200);
    }

    // One published quiz with one question.
    const quizResponse = await request.post(`${API_BASE}/api/v1/courses/${courseId}/quizzes`, {
      headers: authHeaders(instructorToken),
      data: { title: 'Negative Quiz', description: 'One question.' },
    });
    expect(quizResponse.status()).toBe(201);
    quizId = ((await quizResponse.json()) as { data: { quiz: { id: string } } }).data.quiz.id;

    const questionResponse = await request.post(`${API_BASE}/api/v1/quizzes/${quizId}/questions`, {
      headers: authHeaders(instructorToken),
      data: {
        questionText: 'What is 2 + 2?',
        type: 'multiple_choice',
        options: [{ text: '3' }, { text: '4' }],
        correctOptionIndex: 1,
        points: 1,
      },
    });
    expect(questionResponse.status()).toBe(201);
    const questionId = ((await questionResponse.json()) as { data: { question: { id: string } } })
      .data.question.id;

    const publishQuiz = await request.post(`${API_BASE}/api/v1/quizzes/${quizId}/publish`, {
      headers: authHeaders(instructorToken),
    });
    expect(publishQuiz.status()).toBe(200);

    // Student A enrolls, completes both lessons (certificate auto-issues),
    // then starts and submits a correct attempt.
    const enrollResponse = await request.post(`${API_BASE}/api/v1/courses/${courseId}/enroll`, {
      headers: authHeaders(studentAToken),
    });
    expect(enrollResponse.status()).toBe(201);

    for (const lessonId of lessonIds) {
      const progressResponse = await request.post(
        `${API_BASE}/api/v1/courses/${courseId}/lessons/${lessonId}/progress`,
        { headers: authHeaders(studentAToken), data: { status: 'completed' } },
      );
      expect(progressResponse.status()).toBe(200);
    }

    const myCertificates = await request.get(`${API_BASE}/api/v1/certificates/my`, {
      headers: authHeaders(studentAToken),
    });
    expect(myCertificates.status()).toBe(200);
    const certificateBody = (await myCertificates.json()) as {
      data: { certificates: { certificateId: string }[] };
    };
    certificateId = certificateBody.data.certificates[0]?.certificateId as string;
    expect(certificateId).toMatch(/^DFL-/);

    const attemptResponse = await request.post(`${API_BASE}/api/v1/quizzes/${quizId}/attempts`, {
      headers: authHeaders(studentAToken),
    });
    expect(attemptResponse.status()).toBe(201);
    const attemptBody = (await attemptResponse.json()) as { data: { attempt: { id: string } } };
    attemptId = attemptBody.data.attempt.id;

    const submitResponse = await request.post(`${API_BASE}/api/v1/attempts/${attemptId}/submit`, {
      headers: authHeaders(studentAToken),
      // The submit schema takes `selectedAnswer` (number for a choice
      // question) — `selectedOptionIndex` is not a field and strict()
      // rejects it with 400.
      data: { answers: [{ questionId, selectedAnswer: 1 }] },
    });
    expect(submitResponse.status()).toBe(200);
  });

  test('wrong role → 403: a student cannot read admin analytics', async ({ request }) => {
    const response = await request.get(`${API_BASE}/api/v1/admin/analytics/overview`, {
      headers: authHeaders(studentBToken),
    });
    expect(response.status()).toBe(403);
  });

  test('stranger content → 404: student B cannot read student A’s attempt', async ({
    request,
  }) => {
    const response = await request.get(`${API_BASE}/api/v1/attempts/${attemptId}`, {
      headers: authHeaders(studentBToken),
    });
    expect(response.status()).toBe(404);
  });

  test('stranger content → 404: student B cannot read student A’s certificate', async ({
    request,
  }) => {
    const response = await request.get(`${API_BASE}/api/v1/certificates/${certificateId}`, {
      headers: authHeaders(studentBToken),
    });
    expect(response.status()).toBe(404);
  });

  test('duplicate enroll → 409', async ({ request }) => {
    const response = await request.post(`${API_BASE}/api/v1/courses/${courseId}/enroll`, {
      headers: authHeaders(studentAToken),
    });
    expect(response.status()).toBe(409);
  });

  test('submit without enrollment → 403: student B cannot start an attempt', async ({
    request,
  }) => {
    const response = await request.post(`${API_BASE}/api/v1/quizzes/${quizId}/attempts`, {
      headers: authHeaders(studentBToken),
    });
    expect(response.status()).toBe(403);
  });

  test('expired/invalid token → 401', async ({ request }) => {
    const response = await request.get(`${API_BASE}/api/v1/auth/me`, {
      headers: { Authorization: 'Bearer this-token-is-not-a-real-jwt' },
    });
    expect(response.status()).toBe(401);

    const noToken = await request.get(`${API_BASE}/api/v1/auth/me`);
    expect(noToken.status()).toBe(401);
  });
});
