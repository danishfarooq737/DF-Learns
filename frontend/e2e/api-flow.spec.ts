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
 * The full 14-step journey (brief §9) at the API level.
 *
 * The browser version of this journey lives in full-flow.spec.ts, but
 * it is SKIPPED on this VM: the Hatch Chromium build force-enables
 * Local Network Access checks and blocks every navigation from
 * about:blank to localhost (see the skip note in that file). This spec
 * runs the IDENTICAL journey — register → login → browse catalog →
 * create course → curriculum → submit → admin approves → publish →
 * enroll → learn → quiz attempt → certificate issued → verify
 * certificate publicly → instructor analytics → notifications — over
 * real HTTP against the real backend + real mongod + seeded data, with
 * no mocks of the app's own API. The browser UI itself is covered by
 * the jsdom component suite (`npm test`); the day a non-Hatch browser
 * is available on this VM, full-flow.spec.ts is the spec to un-skip.
 */
test('api journey: register → course → enroll → learn → quiz → certificate', async ({
  request,
}) => {
  const runId = Date.now().toString(36);
  const studentEmail = `api-flow-${runId}@example.com`;
  const courseTitle = `API Flow Course ${runId}`;

  // 1. A new student registers and signs in.
  await apiRegister(request, 'API Flow Student', studentEmail);
  const studentToken = await apiLogin(request, studentEmail, STRONG_PASSWORD);

  // 2. The seeded instructor signs in and creates a course.
  const instructorToken = await apiLogin(request, SEED_INSTRUCTOR.email, SEED_INSTRUCTOR.password);
  const adminToken = await apiLogin(request, SEED_ADMIN.email, SEED_ADMIN.password);

  const categoriesResponse = await request.get(`${API_BASE}/api/v1/categories`);
  expect(categoriesResponse.ok()).toBeTruthy();
  const categoriesBody = (await categoriesResponse.json()) as {
    data: { categories: { id: string }[] };
  };
  const categoryId = categoriesBody.data.categories[0]?.id as string;

  const courseResponse = await request.post(`${API_BASE}/api/v1/courses`, {
    headers: authHeaders(instructorToken),
    data: {
      title: courseTitle,
      description: 'A course created by the API E2E suite.',
      difficulty: 'beginner',
      language: 'en',
      learningObjectives: ['Automate everything'],
      prerequisites: [],
      tags: [],
      price: 0,
      categoryId,
    },
  });
  expect(courseResponse.status()).toBe(201);
  const courseId = ((await courseResponse.json()) as { data: { course: { id: string } } }).data
    .course.id;

  // 3. Curriculum: one section, two text lessons.
  const sectionResponse = await request.post(`${API_BASE}/api/v1/courses/${courseId}/sections`, {
    headers: authHeaders(instructorToken),
    data: { title: 'Getting Started' },
  });
  expect(sectionResponse.status()).toBe(201);
  const sectionId = ((await sectionResponse.json()) as { data: { section: { id: string } } }).data
    .section.id;

  const lessonIds: string[] = [];
  for (const lesson of [
    { title: 'Welcome', content: 'Welcome to the API flow course.' },
    { title: 'Setup', content: 'Install the tools first.' },
  ]) {
    const lessonResponse = await request.post(
      `${API_BASE}/api/v1/sections/${sectionId}/lessons`,
      {
        headers: authHeaders(instructorToken),
        data: { ...lesson, type: 'text', durationSeconds: 120 },
      },
    );
    expect(lessonResponse.status()).toBe(201);
    lessonIds.push(
      ((await lessonResponse.json()) as { data: { lesson: { id: string } } }).data.lesson.id,
    );
  }

  // 4. Submit for review, admin approves, instructor publishes.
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

  // 5. The instructor creates + publishes a one-question quiz.
  const quizResponse = await request.post(`${API_BASE}/api/v1/courses/${courseId}/quizzes`, {
    headers: authHeaders(instructorToken),
    data: { title: 'API Flow Quiz', description: 'One question, one point.' },
  });
  expect(quizResponse.status()).toBe(201);
  const quizId = ((await quizResponse.json()) as { data: { quiz: { id: string } } }).data.quiz.id;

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

  // 6. The student finds the course in the public catalog and enrolls.
  const catalogResponse = await request.get(`${API_BASE}/api/v1/courses?search=${courseTitle}`);
  expect(catalogResponse.ok()).toBeTruthy();
  const catalogBody = (await catalogResponse.json()) as {
    data: { courses: { id: string; title: string }[] };
  };
  expect(catalogBody.data.courses.some((course) => course.id === courseId)).toBe(true);

  const enrollResponse = await request.post(`${API_BASE}/api/v1/courses/${courseId}/enroll`, {
    headers: authHeaders(studentToken),
  });
  expect(enrollResponse.status()).toBe(201);

  // 7. Learn: complete both lessons; the enrollment completes and the
  // certificate is auto-issued.
  for (const lessonId of lessonIds) {
    const progressResponse = await request.post(
      `${API_BASE}/api/v1/courses/${courseId}/lessons/${lessonId}/progress`,
      { headers: authHeaders(studentToken), data: { status: 'completed' } },
    );
    expect(progressResponse.status()).toBe(200);
  }

  const myCertificates = await request.get(`${API_BASE}/api/v1/certificates/my`, {
    headers: authHeaders(studentToken),
  });
  expect(myCertificates.status()).toBe(200);
  const certificateBody = (await myCertificates.json()) as {
    data: { certificates: { certificateId: string; courseTitle?: string }[] };
  };
  expect(certificateBody.data.certificates.length).toBe(1);
  const certificateId = certificateBody.data.certificates[0]?.certificateId as string;
  expect(certificateId).toMatch(/^DFL-/);

  // 8. Take the quiz: answer correctly, submit, see the score.
  const attemptResponse = await request.post(`${API_BASE}/api/v1/quizzes/${quizId}/attempts`, {
    headers: authHeaders(studentToken),
  });
  expect(attemptResponse.status()).toBe(201);
  const attemptBody = (await attemptResponse.json()) as { data: { attempt: { id: string } } };
  const attemptId = attemptBody.data.attempt.id;

  const submitResponse = await request.post(`${API_BASE}/api/v1/attempts/${attemptId}/submit`, {
    headers: authHeaders(studentToken),
    data: { answers: [{ questionId, selectedAnswer: 1 }] },
  });
  expect(submitResponse.status()).toBe(200);
  const submitBody = (await submitResponse.json()) as {
    data: {
      attempt?: { passed?: boolean; score?: number; totalPoints?: number; status?: string };
    };
  };
  const submittedAttempt = submitBody.data.attempt;
  expect(submittedAttempt?.status).toBe('submitted');
  expect(submittedAttempt?.passed).toBe(true);
  expect(submittedAttempt?.score).toBe(1);
  expect(submittedAttempt?.totalPoints).toBe(1);

  // 9. The certificate verifies publicly, without any auth.
  const verifyResponse = await request.get(
    `${API_BASE}/api/v1/certificates/verify/${certificateId}`,
  );
  expect(verifyResponse.status()).toBe(200);
  const verifyBody = (await verifyResponse.json()) as {
    data: { verification?: { valid?: boolean; courseTitle?: string } };
  };
  expect(verifyBody.data.verification?.valid).toBe(true);
  expect(verifyBody.data.verification?.courseTitle).toBe(courseTitle);

  // 10. Instructor analytics show the course; the per-course view loads.
  const instructorOverview = await request.get(`${API_BASE}/api/v1/instructor/analytics/overview`, {
    headers: authHeaders(instructorToken),
  });
  expect(instructorOverview.status()).toBe(200);
  const overviewBody = (await instructorOverview.json()) as {
    data: { totalEnrollments?: number; totalCourses?: number };
  };
  expect(overviewBody.data.totalEnrollments).toBeGreaterThanOrEqual(1);
  expect(overviewBody.data.totalCourses).toBeGreaterThanOrEqual(1);

  const courseAnalytics = await request.get(
    `${API_BASE}/api/v1/instructor/analytics/courses/${courseId}`,
    { headers: authHeaders(instructorToken) },
  );
  expect(courseAnalytics.status()).toBe(200);

  // 11. The instructor got a notification about the new enrollment.
  const notificationsResponse = await request.get(`${API_BASE}/api/v1/notifications/`, {
    headers: authHeaders(instructorToken),
  });
  expect(notificationsResponse.status()).toBe(200);
  const notificationsBody = (await notificationsResponse.json()) as {
    data: { notifications: { type: string; message: string }[] };
  };
  const enrollmentNotification = notificationsBody.data.notifications.find(
    (notification) => notification.type === 'enrollment_new',
  );
  expect(enrollmentNotification).toBeDefined();
  expect(enrollmentNotification?.message).toContain(courseTitle);

  const unreadResponse = await request.get(`${API_BASE}/api/v1/notifications/unread-count`, {
    headers: authHeaders(instructorToken),
  });
  expect(unreadResponse.status()).toBe(200);
});
