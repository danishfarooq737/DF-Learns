import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The provider factory is mocked to return null — exactly the situation
 * when no Gemini key is configured — so every AI endpoint must answer
 * 503 AI_NOT_CONFIGURED instead of inventing content.
 */
vi.mock('../services/ai/aiProviderFactory', () => ({
  getAiProvider: () => null,
}));

import { createApp } from '../app';
import { startReplSetTestMongo, stopTestMongo } from './testMongo';
import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import { UserModel, type UserRole } from '../modules/users/user.model';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { CategoryModel } from '../modules/categories/category.model';
import { CourseModel } from '../modules/courses/course.model';
import { CourseSectionModel } from '../modules/curriculum/section.model';
import { LessonModel } from '../modules/curriculum/lesson.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { LessonProgressModel } from '../modules/progress/lessonProgress.model';
import { QuizModel } from '../modules/quizzes/quiz.model';
import { QuestionModel } from '../modules/quizzes/question.model';
import { QuizAttemptModel } from '../modules/quizzes/quizAttempt.model';
import { AiUsageModel } from '../modules/ai/aiUsage.model';
import { LessonSummaryModel } from '../modules/ai/lessonSummary.model';
import { hashPassword } from '../utils/password';

const app = createApp();

const strongPassword = 'StrongPass1';

function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

let userCounter = 0;

async function loginAs(
  role: UserRole,
): Promise<{ userId: string; token: string }> {
  userCounter += 1;
  const email = `ai-nokey-${role}-${userCounter}@example.com`;
  const user = new UserModel({
    name: `Test ${role}`,
    email,
    passwordHash: await hashPassword(strongPassword),
    role,
    emailVerified: true,
  });
  await user.save();
  const loggedIn = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: strongPassword });
  expect(loggedIn.status).toBe(200);
  return { userId: user.id as string, token: loggedIn.body.data.accessToken as string };
}

let replSet: MongoMemoryReplSet | undefined;

beforeAll(async () => {
  replSet = await startReplSetTestMongo();
  await CourseModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseSectionModel.ensureIndexes();
  await LessonModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await LessonProgressModel.ensureIndexes();
  await QuizModel.ensureIndexes();
  await QuestionModel.ensureIndexes();
  await QuizAttemptModel.ensureIndexes();
  await AiUsageModel.ensureIndexes();
  await LessonSummaryModel.ensureIndexes();
}, 300_000);

afterAll(async () => {
  await stopTestMongo(replSet);
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    RefreshTokenModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    CourseModel.deleteMany({}),
    CourseSectionModel.deleteMany({}),
    LessonModel.deleteMany({}),
    EnrollmentModel.deleteMany({}),
    LessonProgressModel.deleteMany({}),
    QuizModel.deleteMany({}),
    QuestionModel.deleteMany({}),
    QuizAttemptModel.deleteMany({}),
    AiUsageModel.deleteMany({}),
    LessonSummaryModel.deleteMany({}),
  ]);
});

describe('AI endpoints without a configured provider', () => {
  it('returns 503 AI_NOT_CONFIGURED on generate-quiz, summary and assistant chat', async () => {
    const instructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const student = await loginAs('student');

    const category = new CategoryModel({
      name: 'Unconfigured AI Category',
      slug: 'unconfigured-ai-category',
    });
    await category.save();

    const course = await request(app)
      .post('/api/v1/courses')
      .set(bearer(instructor.token))
      .send({
        title: 'Unconfigured AI Course',
        description: 'Used to prove the 503 path.',
        categoryId: category.id as string,
        difficulty: 'beginner',
        price: 0,
      });
    expect(course.status).toBe(201);
    const courseId = course.body.data.course.id as string;

    const section = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(instructor.token))
      .send({ title: 'Section' });
    expect(section.status).toBe(201);
    const sectionId = section.body.data.section.id as string;

    const lesson = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(instructor.token))
      .send({
        title: 'Lesson One',
        type: 'text',
        content: 'Some lesson content.',
        durationSeconds: 60,
      });
    expect(lesson.status).toBe(201);
    const lessonId = lesson.body.data.lesson.id as string;

    await request(app)
      .post(`/api/v1/courses/${courseId}/submit`)
      .set(bearer(instructor.token));
    await request(app)
      .post(`/api/v1/courses/${courseId}/approve`)
      .set(bearer(admin.token));
    await request(app)
      .post(`/api/v1/courses/${courseId}/publish`)
      .set(bearer(instructor.token));
    const enrolled = await request(app)
      .post(`/api/v1/courses/${courseId}/enroll`)
      .set(bearer(student.token));
    expect(enrolled.status).toBe(201);

    const quizResponse = await request(app)
      .post(`/api/v1/courses/${courseId}/ai/generate-quiz`)
      .set(bearer(instructor.token))
      .send({ lessonId, questionCount: 3, difficulty: 'beginner' });
    expect(quizResponse.status).toBe(503);
    expect(quizResponse.body.error.code).toBe('AI_NOT_CONFIGURED');
    expect(await QuizModel.countDocuments({}).exec()).toBe(0);

    const summaryResponse = await request(app)
      .post(`/api/v1/courses/${courseId}/lessons/${lessonId}/ai/summary`)
      .set(bearer(student.token));
    expect(summaryResponse.status).toBe(503);
    expect(summaryResponse.body.error.code).toBe('AI_NOT_CONFIGURED');
    expect(await LessonSummaryModel.countDocuments({}).exec()).toBe(0);

    const chatResponse = await request(app)
      .post('/api/v1/ai/assistant/chat')
      .set(bearer(student.token))
      .send({ question: 'What is this lesson about?' });
    expect(chatResponse.status).toBe(503);
    expect(chatResponse.body.error.code).toBe('AI_NOT_CONFIGURED');
  });
});
