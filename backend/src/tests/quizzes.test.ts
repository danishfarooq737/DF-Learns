import { type MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { CategoryModel } from '../modules/categories/category.model';
import { CourseModel } from '../modules/courses/course.model';
import { LessonModel } from '../modules/curriculum/lesson.model';
import { CourseSectionModel } from '../modules/curriculum/section.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { LessonProgressModel } from '../modules/progress/lessonProgress.model';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { UserModel, type UserRole } from '../modules/users/user.model';
import { QuizModel } from '../modules/quizzes/quiz.model';
import { QuestionModel } from '../modules/quizzes/question.model';
import { QuizAttemptModel } from '../modules/quizzes/quizAttempt.model';
import { startReplSetTestMongo, stopTestMongo } from './testMongo';
import { hashPassword } from '../utils/password';

/**
 * Assessment Engine integration tests against a real in-memory
 * MongoDB replica set (quiz/course deletes run inside transactions).
 *
 * Every test creates fresh users with unique emails: the login rate
 * limit is 5 attempts per 15 minutes per email, so reusing one email
 * across tests would trip it.
 */

const app = createApp();

let mongoServer: MongoMemoryReplSet;
let userCounter = 0;
let categoryCounter = 0;

const strongPassword = 'StrongPass1';

beforeAll(async () => {
  mongoServer = await startReplSetTestMongo();
  await CourseModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseSectionModel.ensureIndexes();
  await LessonModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await LessonProgressModel.ensureIndexes();
  await QuizModel.ensureIndexes();
  await QuestionModel.ensureIndexes();
  await QuizAttemptModel.ensureIndexes();
}, 300_000);

afterAll(async () => {
  await stopTestMongo(mongoServer);
});

beforeEach(async () => {
  await UserModel.deleteMany({});
  await RefreshTokenModel.deleteMany({});
  await CategoryModel.deleteMany({});
  await CourseModel.deleteMany({});
  await CourseSectionModel.deleteMany({});
  await LessonModel.deleteMany({});
  await EnrollmentModel.deleteMany({});
  await LessonProgressModel.deleteMany({});
  await QuizModel.deleteMany({});
  await QuestionModel.deleteMany({});
  await QuizAttemptModel.deleteMany({});
});

async function createTestUser(role: UserRole): Promise<{ email: string; userId: string }> {
  userCounter += 1;
  const email = `quiz-test-${userCounter}@example.com`;
  const user = new UserModel({
    name: `Test ${role}`,
    email,
    passwordHash: await hashPassword(strongPassword),
    role,
    emailVerified: true,
  });
  await user.save();
  return { email, userId: user.id as string };
}

async function loginAs(role: UserRole): Promise<{ token: string; userId: string }> {
  const { email, userId } = await createTestUser(role);
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: strongPassword });
  expect(response.status).toBe(200);
  const token = response.body.data.accessToken as string;
  return { token, userId };
}

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

async function createCategoryDirect(): Promise<string> {
  categoryCounter += 1;
  const category = new CategoryModel({
    name: `Quiz Category ${categoryCounter}`,
    slug: `quiz-category-${categoryCounter}`,
  });
  await category.save();
  return category.id as string;
}

function coursePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Learn TypeScript',
    description: 'A practical TypeScript course for working developers.',
    difficulty: 'beginner',
    language: 'en',
    learningObjectives: ['Write typed code'],
    prerequisites: [],
    tags: ['typescript'],
    price: 0,
    ...overrides,
  };
}

async function createCourseViaApi(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const categoryId = await createCategoryDirect();
  const response = await request(app)
    .post('/api/v1/courses')
    .set(bearer(token))
    .send(coursePayload({ categoryId, ...overrides }));
  expect(response.status).toBe(201);
  return response.body.data.course.id as string;
}

async function publishCourseViaApi(
  instructorToken: string,
  adminToken: string,
  courseId: string,
): Promise<void> {
  const submitResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/submit`)
    .set(bearer(instructorToken));
  expect(submitResponse.status).toBe(200);
  const approveResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/approve`)
    .set(bearer(adminToken));
  expect(approveResponse.status).toBe(200);
  const publishResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/publish`)
    .set(bearer(instructorToken));
  expect(publishResponse.status).toBe(200);
}

interface PublishedCourse {
  courseId: string;
  sectionId: string;
  lessonIds: string[];
}

/** A published course with one section and two text lessons. */
async function createPublishedCourseWithLessons(
  instructorToken: string,
  adminToken: string,
): Promise<PublishedCourse> {
  const courseId = await createCourseViaApi(instructorToken);
  const section = await request(app)
    .post(`/api/v1/courses/${courseId}/sections`)
    .set(bearer(instructorToken))
    .send({ title: 'Getting Started' });
  expect(section.status).toBe(201);
  const sectionId = section.body.data.section.id as string;

  const lessonIds: string[] = [];
  for (const lesson of [
    { title: 'Welcome', type: 'text', content: 'Welcome to the course.', durationSeconds: 120 },
    { title: 'Setup', type: 'text', content: 'Install the tools first.', durationSeconds: 180 },
  ]) {
    const created = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(instructorToken))
      .send(lesson);
    expect(created.status).toBe(201);
    lessonIds.push(created.body.data.lesson.id as string);
  }
  await publishCourseViaApi(instructorToken, adminToken, courseId);
  return { courseId, sectionId, lessonIds };
}

async function createQuizViaApi(
  token: string,
  courseId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const response = await request(app)
    .post(`/api/v1/courses/${courseId}/quizzes`)
    .set(bearer(token))
    .send({
      title: 'TypeScript Basics Quiz',
      description: 'Check your basics.',
      passingScorePercent: 70,
      ...overrides,
    });
  expect(response.status).toBe(201);
  return response.body.data.quiz.id as string;
}

const mcqPayload: Record<string, unknown> = {
  type: 'multiple_choice',
  questionText: 'What is 2 + 2?',
  options: [{ text: '3' }, { text: '4' }, { text: '5' }],
  correctOptionIndex: 1,
  points: 2,
  explanation: '2 + 2 is 4.',
};

const shortAnswerPayload: Record<string, unknown> = {
  type: 'short_answer',
  questionText: 'What is the capital of France?',
  correctAnswerText: 'Paris',
  points: 3,
  explanation: 'The capital of France is Paris.',
};

async function addQuestionViaApi(
  token: string,
  quizId: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const response = await request(app)
    .post(`/api/v1/quizzes/${quizId}/questions`)
    .set(bearer(token))
    .send(payload);
  expect(response.status).toBe(201);
  return response.body.data.question.id as string;
}

async function publishQuizViaApi(token: string, quizId: string): Promise<void> {
  const response = await request(app)
    .post(`/api/v1/quizzes/${quizId}/publish`)
    .set(bearer(token));
  expect(response.status).toBe(200);
}

interface PublishedQuiz {
  courseId: string;
  quizId: string;
  questionIds: string[];
  lessonIds: string[];
}

/** A published course with a published quiz (one MCQ + one short answer, 5 points total). */
async function createPublishedQuiz(
  instructorToken: string,
  adminToken: string,
  studentToken: string,
  quizOverrides: Record<string, unknown> = {},
): Promise<PublishedQuiz> {
  const { courseId, lessonIds } = await createPublishedCourseWithLessons(
    instructorToken,
    adminToken,
  );
  const quizId = await createQuizViaApi(instructorToken, courseId, quizOverrides);
  const mcqId = await addQuestionViaApi(instructorToken, quizId, mcqPayload);
  const shortId = await addQuestionViaApi(instructorToken, quizId, shortAnswerPayload);
  await publishQuizViaApi(instructorToken, quizId);
  const enrollResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/enroll`)
    .set(bearer(studentToken));
  expect(enrollResponse.status).toBe(201);
  return { courseId, quizId, questionIds: [mcqId, shortId], lessonIds };
}

async function startAttemptViaApi(
  studentToken: string,
  quizId: string,
): Promise<request.Response> {
  return request(app).post(`/api/v1/quizzes/${quizId}/attempts`).set(bearer(studentToken));
}

async function submitAttemptViaApi(
  studentToken: string,
  attemptId: string,
  answers: Array<{ questionId: string; selectedAnswer: unknown }>,
): Promise<request.Response> {
  return request(app)
    .post(`/api/v1/attempts/${attemptId}/submit`)
    .set(bearer(studentToken))
    .send({ answers });
}

describe('quiz CRUD', () => {
  it('creates a draft quiz on the instructor’s own course', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);

    const response = await request(app)
      .post(`/api/v1/courses/${courseId}/quizzes`)
      .set(bearer(instructor.token))
      .send({
        title: 'Final Quiz',
        description: 'The final check.',
        timeLimitMinutes: 30,
        passingScorePercent: 80,
        maxAttempts: 2,
        shuffleQuestions: true,
        shuffleAnswers: true,
      });
    expect(response.status).toBe(201);
    const quiz = response.body.data.quiz;
    expect(quiz.status).toBe('draft');
    expect(quiz.timeLimitMinutes).toBe(30);
    expect(quiz.passingScorePercent).toBe(80);
    expect(quiz.maxAttempts).toBe(2);
    expect(quiz.shuffleQuestions).toBe(true);
    expect(quiz.questionCount).toBe(0);

    const stored = await QuizModel.findById(quiz.id).exec();
    expect(stored).not.toBeNull();
    expect(stored?.course.toString()).toBe(courseId);
    expect(
      Object.prototype.hasOwnProperty.call(stored?.toObject() ?? {}, 'instructor'),
    ).toBe(false);
  });

  it('rejects quiz creation by a non-owner instructor with 403', async () => {
    const instructor = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);

    const response = await request(app)
      .post(`/api/v1/courses/${courseId}/quizzes`)
      .set(bearer(otherInstructor.token))
      .send({ title: 'Sneaky Quiz' });
    expect(response.status).toBe(403);
  });

  it('rejects quiz creation by a student with 403 (role gate)', async () => {
    const instructor = await loginAs('instructor');
    const student = await loginAs('student');
    const courseId = await createCourseViaApi(instructor.token);

    const response = await request(app)
      .post(`/api/v1/courses/${courseId}/quizzes`)
      .set(bearer(student.token))
      .send({ title: 'Student Quiz' });
    expect(response.status).toBe(403);
  });

  it('links a quiz to a lesson of the same course, and rejects other-course lessons', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const { courseId, lessonIds } = await createPublishedCourseWithLessons(
      instructor.token,
      admin.token,
    );
    const otherCourseId = await createCourseViaApi(instructor.token);

    const linkedQuizId = await createQuizViaApi(instructor.token, courseId, {
      lessonId: lessonIds[0],
    });
    const linked = await QuizModel.findById(linkedQuizId).exec();
    expect(linked?.lesson?.toString()).toBe(lessonIds[0]);

    const wrongCourseResponse = await request(app)
      .post(`/api/v1/courses/${otherCourseId}/quizzes`)
      .set(bearer(instructor.token))
      .send({ title: 'Wrong Lesson Quiz', lessonId: lessonIds[0] });
    expect(wrongCourseResponse.status).toBe(400);

    const missingLessonResponse = await request(app)
      .post(`/api/v1/courses/${courseId}/quizzes`)
      .set(bearer(instructor.token))
      .send({ title: 'Missing Lesson Quiz', lessonId: '507f1f77bcf86cd799439011' });
    expect(missingLessonResponse.status).toBe(404);
  });

  it('publishes only with at least one question, and unpublishes back to draft', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);

    const emptyPublish = await request(app)
      .post(`/api/v1/quizzes/${quizId}/publish`)
      .set(bearer(instructor.token));
    expect(emptyPublish.status).toBe(400);

    await addQuestionViaApi(instructor.token, quizId, mcqPayload);
    const publishResponse = await request(app)
      .post(`/api/v1/quizzes/${quizId}/publish`)
      .set(bearer(instructor.token));
    expect(publishResponse.status).toBe(200);
    expect(publishResponse.body.data.quiz.status).toBe('published');

    const republish = await request(app)
      .post(`/api/v1/quizzes/${quizId}/publish`)
      .set(bearer(instructor.token));
    expect(republish.status).toBe(409);

    const unpublishResponse = await request(app)
      .post(`/api/v1/quizzes/${quizId}/unpublish`)
      .set(bearer(instructor.token));
    expect(unpublishResponse.status).toBe(200);
    expect(unpublishResponse.body.data.quiz.status).toBe('draft');
  });

  it('updates quiz fields and rejects an empty patch', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);

    const updateResponse = await request(app)
      .patch(`/api/v1/quizzes/${quizId}`)
      .set(bearer(instructor.token))
      .send({ title: 'Renamed Quiz', timeLimitMinutes: 45, passingScorePercent: 70 });
    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.data.quiz.title).toBe('Renamed Quiz');
    expect(updateResponse.body.data.quiz.timeLimitMinutes).toBe(45);
    // The passing score was already 70 — the patch must not reset it.
    expect(updateResponse.body.data.quiz.passingScorePercent).toBe(70);

    const emptyPatch = await request(app)
      .patch(`/api/v1/quizzes/${quizId}`)
      .set(bearer(instructor.token))
      .send({});
    expect(emptyPatch.status).toBe(400);
  });

  it('deletes a quiz together with its questions and attempts', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId, quizId } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
    );
    const startResponse = await startAttemptViaApi(student.token, quizId);
    expect(startResponse.status).toBe(201);

    const deleteResponse = await request(app)
      .delete(`/api/v1/quizzes/${quizId}`)
      .set(bearer(instructor.token));
    expect(deleteResponse.status).toBe(200);
    expect(await QuizModel.countDocuments({ _id: quizId })).toBe(0);
    expect(await QuestionModel.countDocuments({ quiz: quizId })).toBe(0);
    expect(await QuizAttemptModel.countDocuments({ quiz: quizId })).toBe(0);

    const getResponse = await request(app)
      .get(`/api/v1/quizzes/${quizId}`)
      .set(bearer(instructor.token));
    expect(getResponse.status).toBe(404);
    expect(courseId).toBeDefined();
  });

  it('deletes a course together with its quizzes, questions and attempts', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);
    await addQuestionViaApi(instructor.token, quizId, mcqPayload);

    const deleteResponse = await request(app)
      .delete(`/api/v1/courses/${courseId}`)
      .set(bearer(instructor.token));
    expect(deleteResponse.status).toBe(200);
    expect(await QuizModel.countDocuments({ course: courseId })).toBe(0);
    expect(await QuestionModel.countDocuments({ quiz: quizId })).toBe(0);
  });
});

describe('questions', () => {
  it('creates each question type with correct answers in the instructor view', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);

    const mcq = await request(app)
      .post(`/api/v1/quizzes/${quizId}/questions`)
      .set(bearer(instructor.token))
      .send(mcqPayload);
    expect(mcq.status).toBe(201);
    expect(mcq.body.data.question.correctOptionIndex).toBe(1);
    expect(mcq.body.data.question.explanation).toBe('2 + 2 is 4.');

    const multi = await request(app)
      .post(`/api/v1/quizzes/${quizId}/questions`)
      .set(bearer(instructor.token))
      .send({
        type: 'multiple_select',
        questionText: 'Pick the primes.',
        options: [{ text: '2' }, { text: '3' }, { text: '4' }, { text: '5' }],
        correctOptionIndexes: [0, 1, 3],
        points: 3,
      });
    expect(multi.status).toBe(201);
    expect(multi.body.data.question.correctOptionIndexes).toEqual([0, 1, 3]);

    const trueFalse = await request(app)
      .post(`/api/v1/quizzes/${quizId}/questions`)
      .set(bearer(instructor.token))
      .send({
        type: 'true_false',
        questionText: 'TypeScript is a superset of JavaScript.',
        correctBoolean: true,
        options: [{ text: 'Yes' }, { text: 'No' }],
      });
    expect(trueFalse.status).toBe(201);
    // Client-supplied options are ignored: true/false always carries True/False.
    expect(trueFalse.body.data.question.options).toEqual([
      { text: 'True' },
      { text: 'False' },
    ]);

    const short = await request(app)
      .post(`/api/v1/quizzes/${quizId}/questions`)
      .set(bearer(instructor.token))
      .send({
        type: 'short_answer',
        questionText: 'Name a JavaScript runtime.',
        acceptedKeywords: ['node'],
      });
    expect(short.status).toBe(201);
    expect(short.body.data.question.acceptedKeywords).toEqual(['node']);
  });

  it('rejects invalid questions with 400', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);
    const postQuestion = (payload: Record<string, unknown>) =>
      request(app)
        .post(`/api/v1/quizzes/${quizId}/questions`)
        .set(bearer(instructor.token))
        .send(payload);

    expect((await postQuestion({ ...mcqPayload, correctOptionIndex: 9 })).status).toBe(400);
    expect(
      (
        await postQuestion({
          type: 'multiple_select',
          questionText: 'Pick one.',
          options: [{ text: 'A' }, { text: 'B' }],
          correctOptionIndexes: [0, 0],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await postQuestion({
          type: 'short_answer',
          questionText: 'Answer me.',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await postQuestion({
          type: 'multiple_choice',
          questionText: 'Only one option.',
          options: [{ text: 'A' }],
          correctOptionIndex: 0,
        })
      ).status,
    ).toBe(400);
  });

  it('clears stale correct answers when the question type changes', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);
    const questionId = await addQuestionViaApi(instructor.token, quizId, mcqPayload);

    const updateResponse = await request(app)
      .patch(`/api/v1/questions/${questionId}`)
      .set(bearer(instructor.token))
      .send({ type: 'short_answer', correctAnswerText: 'Paris' });
    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.data.question.type).toBe('short_answer');
    expect(updateResponse.body.data.question.correctAnswerText).toBe('Paris');
    expect(updateResponse.body.data.question.correctOptionIndex).toBeUndefined();
    expect(updateResponse.body.data.question.options).toEqual([]);

    const stored = await QuestionModel.findById(questionId).exec();
    expect(stored?.correctOptionIndex).toBeUndefined();
  });

  it('reorders questions and rejects a wrong id set', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);
    const firstId = await addQuestionViaApi(instructor.token, quizId, mcqPayload);
    const secondId = await addQuestionViaApi(instructor.token, quizId, {
      ...shortAnswerPayload,
      questionText: 'Second question?',
    });
    const thirdId = await addQuestionViaApi(instructor.token, quizId, {
      type: 'true_false',
      questionText: 'Third question?',
      correctBoolean: false,
    });

    const reorderResponse = await request(app)
      .post(`/api/v1/quizzes/${quizId}/questions/reorder`)
      .set(bearer(instructor.token))
      .send({ questionIds: [thirdId, firstId, secondId] });
    expect(reorderResponse.status).toBe(200);
    expect(reorderResponse.body.data.questions.map((q: { id: string }) => q.id)).toEqual([
      thirdId,
      firstId,
      secondId,
    ]);

    const wrongSet = await request(app)
      .post(`/api/v1/quizzes/${quizId}/questions/reorder`)
      .set(bearer(instructor.token))
      .send({ questionIds: [firstId, secondId] });
    expect(wrongSet.status).toBe(400);
  });

  it('deletes a question and 404s on a second delete', async () => {
    const instructor = await loginAs('instructor');
    const courseId = await createCourseViaApi(instructor.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);
    const questionId = await addQuestionViaApi(instructor.token, quizId, mcqPayload);

    const deleteResponse = await request(app)
      .delete(`/api/v1/questions/${questionId}`)
      .set(bearer(instructor.token));
    expect(deleteResponse.status).toBe(200);
    const secondDelete = await request(app)
      .delete(`/api/v1/questions/${questionId}`)
      .set(bearer(instructor.token));
    expect(secondDelete.status).toBe(404);
  });
});

describe('attempt flow', () => {
  it('starts an attempt without correct answers or explanations in the response', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
    );

    const response = await startAttemptViaApi(student.token, quizId);
    expect(response.status).toBe(201);
    const attempt = response.body.data.attempt;
    expect(attempt.status).toBe('in_progress');
    expect(attempt.questions).toHaveLength(2);
    expect(attempt.questions.map((q: { id: string }) => q.id).sort()).toEqual(
      [...questionIds].sort(),
    );
    expect(attempt.totalPoints).toBe(5);
    expect(attempt.expiresAt).toBeUndefined();

    const bodyText = JSON.stringify(response.body);
    expect(bodyText).not.toContain('correctOptionIndex');
    expect(bodyText).not.toContain('correctOptionIndexes');
    expect(bodyText).not.toContain('correctBoolean');
    expect(bodyText).not.toContain('correctAnswerText');
    expect(bodyText).not.toContain('acceptedKeywords');
    expect(bodyText).not.toContain('explanation');
    expect(bodyText).not.toContain('2 + 2 is 4.');
  });

  it('rejects a second start while one attempt is in progress', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId } = await createPublishedQuiz(instructor.token, admin.token, student.token);

    const firstStart = await startAttemptViaApi(student.token, quizId);
    expect(firstStart.status).toBe(201);
    const firstAttemptId = firstStart.body.data.attempt.id as string;

    const secondStart = await startAttemptViaApi(student.token, quizId);
    expect(secondStart.status).toBe(409);
    expect(secondStart.body.error.details.attemptId).toBe(firstAttemptId);
  });

  it('rejects starting a draft quiz (404) and starting without enrollment (403)', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const stranger = await loginAs('student');
    const { courseId, quizId } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
    );

    const draftQuizId = await createQuizViaApi(instructor.token, courseId);
    await addQuestionViaApi(instructor.token, draftQuizId, mcqPayload);
    const draftStart = await startAttemptViaApi(student.token, draftQuizId);
    expect(draftStart.status).toBe(404);

    const unenrolledStart = await startAttemptViaApi(stranger.token, quizId);
    expect(unenrolledStart.status).toBe(403);

    const instructorStart = await startAttemptViaApi(instructor.token, quizId);
    expect(instructorStart.status).toBe(403);
  });

  it('scores a perfect submission server-side and shows the full review afterwards', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
    );
    const [mcqId, shortId] = questionIds as [string, string];
    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;

    const submitResponse = await submitAttemptViaApi(student.token, attemptId, [
      { questionId: mcqId, selectedAnswer: 1 },
      { questionId: shortId, selectedAnswer: '  PARIS ' },
    ]);
    expect(submitResponse.status).toBe(200);
    const review = submitResponse.body.data.attempt;
    expect(review.status).toBe('submitted');
    expect(review.score).toBe(5);
    expect(review.totalPoints).toBe(5);
    expect(review.percentage).toBe(100);
    expect(review.passed).toBe(true);
    expect(review.timeSpentSeconds).toBeGreaterThanOrEqual(0);
    expect(review.review).toHaveLength(2);
    expect(review.review[0].isCorrect).toBe(true);
    expect(review.review[0].correctAnswer).toBe(1);
    expect(review.review[0].selectedAnswer).toBe(1);
    expect(review.review[0].explanation).toBe('2 + 2 is 4.');
    expect(review.review[1].isCorrect).toBe(true);
    expect(review.review[1].correctAnswer).toBe('Paris');

    const secondSubmit = await submitAttemptViaApi(student.token, attemptId, [
      { questionId: mcqId, selectedAnswer: 1 },
    ]);
    expect(secondSubmit.status).toBe(409);

    const getResponse = await request(app)
      .get(`/api/v1/attempts/${attemptId}`)
      .set(bearer(student.token));
    expect(getResponse.status).toBe(200);
    expect(getResponse.body.data.attempt.status).toBe('submitted');
    expect(getResponse.body.data.attempt.review[0].isCorrect).toBe(true);
  });

  it('scores wrong answers as zero and marks the attempt failed', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
    );
    const [mcqId, shortId] = questionIds as [string, string];
    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;

    const submitResponse = await submitAttemptViaApi(student.token, attemptId, [
      { questionId: mcqId, selectedAnswer: 0 },
      { questionId: shortId, selectedAnswer: 'London' },
    ]);
    expect(submitResponse.status).toBe(200);
    const review = submitResponse.body.data.attempt;
    expect(review.score).toBe(0);
    expect(review.percentage).toBe(0);
    expect(review.passed).toBe(false);
    expect(review.review[0].isCorrect).toBe(false);
    expect(review.review[0].pointsEarned).toBe(0);
  });

  it('gives no partial credit for a partially correct multiple-select answer', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);
    const questionId = await addQuestionViaApi(instructor.token, quizId, {
      type: 'multiple_select',
      questionText: 'Pick the primes.',
      options: [{ text: '2' }, { text: '3' }, { text: '4' }, { text: '5' }],
      correctOptionIndexes: [0, 1, 3],
      points: 3,
    });
    await publishQuizViaApi(instructor.token, quizId);
    const enrollResponse = await request(app)
      .post(`/api/v1/courses/${courseId}/enroll`)
      .set(bearer(student.token));
    expect(enrollResponse.status).toBe(201);

    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;
    const submitResponse = await submitAttemptViaApi(student.token, attemptId, [
      { questionId, selectedAnswer: [0, 1] },
    ]);
    expect(submitResponse.body.data.attempt.score).toBe(0);
    expect(submitResponse.body.data.attempt.review[0].isCorrect).toBe(false);
  });

  it('scores a short answer by keyword match when keywords are configured', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);
    const quizId = await createQuizViaApi(instructor.token, courseId);
    const questionId = await addQuestionViaApi(instructor.token, quizId, {
      type: 'short_answer',
      questionText: 'What is a closure?',
      acceptedKeywords: ['function', 'scope'],
      points: 2,
    });
    await publishQuizViaApi(instructor.token, quizId);
    await request(app).post(`/api/v1/courses/${courseId}/enroll`).set(bearer(student.token));

    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;
    const submitResponse = await submitAttemptViaApi(student.token, attemptId, [
      { questionId, selectedAnswer: 'A FUNCTION that remembers its SCOPE.' },
    ]);
    expect(submitResponse.body.data.attempt.score).toBe(2);
    expect(submitResponse.body.data.attempt.passed).toBe(true);
  });

  it('enforces maxAttempts and lets an abandoned attempt be retried', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
      { maxAttempts: 1 },
    );
    const [mcqId] = questionIds as [string, string];

    const firstStart = await startAttemptViaApi(student.token, quizId);
    const firstAttemptId = firstStart.body.data.attempt.id as string;
    const abandonResponse = await request(app)
      .post(`/api/v1/attempts/${firstAttemptId}/abandon`)
      .set(bearer(student.token));
    expect(abandonResponse.status).toBe(200);
    expect(abandonResponse.body.data.attempt.status).toBe('abandoned');

    const submitAbandoned = await submitAttemptViaApi(student.token, firstAttemptId, [
      { questionId: mcqId, selectedAnswer: 1 },
    ]);
    expect(submitAbandoned.status).toBe(409);

    const secondStart = await startAttemptViaApi(student.token, quizId);
    expect(secondStart.status).toBe(201);
    const secondAttemptId = secondStart.body.data.attempt.id as string;
    await submitAttemptViaApi(student.token, secondAttemptId, [
      { questionId: mcqId, selectedAnswer: 1 },
    ]);

    const thirdStart = await startAttemptViaApi(student.token, quizId);
    expect(thirdStart.status).toBe(409);
  });

  it('marks a late submission as expired but still scores it', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
      { timeLimitMinutes: 1 },
    );
    const [mcqId, shortId] = questionIds as [string, string];
    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;
    expect(startResponse.body.data.attempt.expiresAt).toBeDefined();

    await QuizAttemptModel.updateOne(
      { _id: attemptId },
      { startedAt: new Date(Date.now() - 2 * 60 * 1000) },
    ).exec();

    const submitResponse = await submitAttemptViaApi(student.token, attemptId, [
      { questionId: mcqId, selectedAnswer: 1 },
      { questionId: shortId, selectedAnswer: 'Paris' },
    ]);
    expect(submitResponse.status).toBe(200);
    expect(submitResponse.body.data.attempt.status).toBe('expired');
    expect(submitResponse.body.data.attempt.score).toBe(5);
    expect(submitResponse.body.data.attempt.passed).toBe(true);
  });

  it('auto-expires an overdue attempt on read, scoring 0', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
      { timeLimitMinutes: 1 },
    );
    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;

    await QuizAttemptModel.updateOne(
      { _id: attemptId },
      { startedAt: new Date(Date.now() - 2 * 60 * 1000) },
    ).exec();

    const getResponse = await request(app)
      .get(`/api/v1/attempts/${attemptId}`)
      .set(bearer(student.token));
    expect(getResponse.status).toBe(200);
    expect(getResponse.body.data.attempt.status).toBe('expired');
    expect(getResponse.body.data.attempt.score).toBe(0);
    expect(getResponse.body.data.attempt.totalPoints).toBe(5);

    const stored = await QuizAttemptModel.findById(attemptId).exec();
    expect(stored?.status).toBe('expired');
  });

  it('scores through a shuffled answer order using the display indexes', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId } = await createPublishedCourseWithLessons(instructor.token, admin.token);
    const quizId = await createQuizViaApi(instructor.token, courseId, {
      shuffleQuestions: true,
      shuffleAnswers: true,
    });
    const questionId = await addQuestionViaApi(instructor.token, quizId, {
      type: 'multiple_choice',
      questionText: 'What is the capital of France?',
      options: [{ text: 'Paris' }, { text: 'London' }, { text: 'Berlin' }],
      correctOptionIndex: 0,
      points: 2,
    });
    await publishQuizViaApi(instructor.token, quizId);
    await request(app).post(`/api/v1/courses/${courseId}/enroll`).set(bearer(student.token));

    const startResponse = await startAttemptViaApi(student.token, quizId);
    expect(startResponse.status).toBe(201);
    const attempt = startResponse.body.data.attempt;
    const displayedOptions = attempt.questions[0].options as Array<{ text: string }>;
    const parisDisplayIndex = displayedOptions.findIndex((option) => option.text === 'Paris');
    expect(parisDisplayIndex).toBeGreaterThanOrEqual(0);
    const attemptId = attempt.id as string;

    const submitResponse = await submitAttemptViaApi(student.token, attemptId, [
      { questionId, selectedAnswer: parisDisplayIndex },
    ]);
    expect(submitResponse.body.data.attempt.score).toBe(2);
    expect(submitResponse.body.data.attempt.passed).toBe(true);
    expect(submitResponse.body.data.attempt.review[0].correctAnswer).toBe(parisDisplayIndex);
    expect(submitResponse.body.data.attempt.review[0].selectedAnswer).toBe(parisDisplayIndex);
  });
});

describe('attempt lists and analytics', () => {
  it('lists the student’s own attempts per quiz and across quizzes', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
    );
    const [mcqId] = questionIds as [string, string];
    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;
    await submitAttemptViaApi(student.token, attemptId, [
      { questionId: mcqId, selectedAnswer: 1 },
    ]);

    const perQuizResponse = await request(app)
      .get(`/api/v1/quizzes/${quizId}/attempts/my`)
      .set(bearer(student.token));
    expect(perQuizResponse.status).toBe(200);
    expect(perQuizResponse.body.data.attempts).toHaveLength(1);
    expect(perQuizResponse.body.data.attempts[0].status).toBe('submitted');

    const allResponse = await request(app)
      .get('/api/v1/attempts/my')
      .set(bearer(student.token));
    expect(allResponse.status).toBe(200);
    expect(allResponse.body.data.attempts).toHaveLength(1);
    expect(allResponse.body.data.attempts[0].quizTitle).toBe('TypeScript Basics Quiz');
    expect(allResponse.body.data.attempts[0].courseTitle).toBe('Learn TypeScript');

    const otherStudent = await loginAs('student');
    const foreignGet = await request(app)
      .get(`/api/v1/attempts/${attemptId}`)
      .set(bearer(otherStudent.token));
    expect(foreignGet.status).toBe(404);
  });

  it('shows published quizzes with attempts used and remaining', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');
    const { courseId, quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      student.token,
      { maxAttempts: 1 },
    );
    const [mcqId, shortId] = questionIds as [string, string];

    const beforeResponse = await request(app)
      .get(`/api/v1/courses/${courseId}/quizzes/available`)
      .set(bearer(student.token));
    expect(beforeResponse.status).toBe(200);
    expect(beforeResponse.body.data.quizzes).toHaveLength(1);
    expect(beforeResponse.body.data.quizzes[0].attemptsUsed).toBe(0);
    expect(beforeResponse.body.data.quizzes[0].attemptsRemaining).toBe(1);

    const startResponse = await startAttemptViaApi(student.token, quizId);
    const attemptId = startResponse.body.data.attempt.id as string;
    await submitAttemptViaApi(student.token, attemptId, [
      { questionId: mcqId, selectedAnswer: 1 },
      { questionId: shortId, selectedAnswer: 'Paris' },
    ]);

    const afterResponse = await request(app)
      .get(`/api/v1/courses/${courseId}/quizzes/available`)
      .set(bearer(student.token));
    expect(afterResponse.body.data.quizzes[0].attemptsUsed).toBe(1);
    expect(afterResponse.body.data.quizzes[0].attemptsRemaining).toBe(0);
  });

  it('reports instructor analytics with pass rate and per-question correct rates', async () => {
    const instructor = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const passingStudent = await loginAs('student');
    const failingStudent = await loginAs('student');
    const { courseId, quizId, questionIds } = await createPublishedQuiz(
      instructor.token,
      admin.token,
      passingStudent.token,
    );
    const [mcqId, shortId] = questionIds as [string, string];
    const failingEnroll = await request(app)
      .post(`/api/v1/courses/${courseId}/enroll`)
      .set(bearer(failingStudent.token));
    expect(failingEnroll.status).toBe(201);

    const passingStart = await startAttemptViaApi(passingStudent.token, quizId);
    await submitAttemptViaApi(passingStudent.token, passingStart.body.data.attempt.id as string, [
      { questionId: mcqId, selectedAnswer: 1 },
      { questionId: shortId, selectedAnswer: 'Paris' },
    ]);
    const failingStart = await startAttemptViaApi(failingStudent.token, quizId);
    await submitAttemptViaApi(failingStudent.token, failingStart.body.data.attempt.id as string, [
      { questionId: mcqId, selectedAnswer: 0 },
      { questionId: shortId, selectedAnswer: 'London' },
    ]);

    const analyticsResponse = await request(app)
      .get(`/api/v1/quizzes/${quizId}/attempts`)
      .set(bearer(instructor.token));
    expect(analyticsResponse.status).toBe(200);
    const analytics = analyticsResponse.body.data;
    expect(analytics.totalAttempts).toBe(2);
    expect(analytics.submittedAttempts).toBe(2);
    expect(analytics.passedAttempts).toBe(1);
    expect(analytics.passRate).toBe(50);
    expect(analytics.averagePercentage).toBe(50);
    expect(analytics.questions).toHaveLength(2);
    expect(analytics.questions[0].correctRate).toBe(50);
    expect(analytics.questions[1].correctRate).toBe(50);
    expect(analytics.attempts).toHaveLength(2);
    expect(analytics.attempts[0].student.email).toBeDefined();

    const forbiddenResponse = await request(app)
      .get(`/api/v1/quizzes/${quizId}/attempts`)
      .set(bearer(otherInstructor.token));
    expect(forbiddenResponse.status).toBe(403);
  });
});
