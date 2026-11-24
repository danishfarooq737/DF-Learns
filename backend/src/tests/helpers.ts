import type { Express } from 'express';
import request from 'supertest';
import { CategoryModel } from '../modules/categories/category.model';
import { UserModel, type UserRole } from '../modules/users/user.model';
import { hashPassword } from '../utils/password';

/**
 * Shared integration-test helpers (Sprint 7). Earlier test files
 * duplicate these helpers per file; new tests import them from here so
 * the setup stays identical everywhere.
 *
 * Every test creates fresh users with unique emails: the login rate
 * limit is 5 attempts per 15 minutes per email, so reusing one email
 * across tests would trip it.
 */

let userCounter = 0;
let categoryCounter = 0;

export const strongPassword = 'StrongPass1';

export async function createTestUser(
  role: UserRole,
): Promise<{ email: string; userId: string }> {
  userCounter += 1;
  const email = `helper-test-${userCounter}@example.com`;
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

export async function loginAs(
  app: Express,
  role: UserRole,
): Promise<{ token: string; userId: string }> {
  const { email, userId } = await createTestUser(role);
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: strongPassword });
  if (response.status !== 200) {
    throw new Error(`Login failed for ${role}: ${response.status}`);
  }
  const token = response.body.data.accessToken as string;
  return { token, userId };
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

export async function createCategoryDirect(): Promise<string> {
  categoryCounter += 1;
  const category = new CategoryModel({
    name: `Helper Category ${categoryCounter}`,
    slug: `helper-category-${categoryCounter}`,
  });
  await category.save();
  return category.id as string;
}

export function coursePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

export async function createCourseViaApi(
  app: Express,
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const categoryId = await createCategoryDirect();
  const response = await request(app)
    .post('/api/v1/courses')
    .set(bearer(token))
    .send(coursePayload({ categoryId, ...overrides }));
  if (response.status !== 201) {
    throw new Error(`Course creation failed: ${response.status}`);
  }
  return response.body.data.course.id as string;
}

export async function publishCourseViaApi(
  app: Express,
  instructorToken: string,
  adminToken: string,
  courseId: string,
): Promise<void> {
  const submitResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/submit`)
    .set(bearer(instructorToken));
  if (submitResponse.status !== 200) {
    throw new Error(`Course submit failed: ${submitResponse.status}`);
  }
  const approveResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/approve`)
    .set(bearer(adminToken));
  if (approveResponse.status !== 200) {
    throw new Error(`Course approve failed: ${approveResponse.status}`);
  }
  const publishResponse = await request(app)
    .post(`/api/v1/courses/${courseId}/publish`)
    .set(bearer(instructorToken));
  if (publishResponse.status !== 200) {
    throw new Error(`Course publish failed: ${publishResponse.status}`);
  }
}

export interface CourseWithLessons {
  courseId: string;
  lessonIds: string[];
}

/** A published course with two text lessons and one video lesson. */
export async function createPublishedCourseWithLessons(
  app: Express,
  instructorToken: string,
  adminToken: string,
  price = 0,
): Promise<CourseWithLessons> {
  const courseId = await createCourseViaApi(app, instructorToken, { price });
  const section = await request(app)
    .post(`/api/v1/courses/${courseId}/sections`)
    .set(bearer(instructorToken))
    .send({ title: 'Getting Started' });
  if (section.status !== 201) {
    throw new Error(`Section creation failed: ${section.status}`);
  }
  const sectionId = section.body.data.section.id as string;

  const lessonIds: string[] = [];
  const lessons = [
    { title: 'Welcome', type: 'text', content: 'Welcome to the course.', durationSeconds: 120 },
    { title: 'Setup', type: 'text', content: 'Install the tools first.', durationSeconds: 180 },
    {
      title: 'Watch the intro',
      type: 'video',
      content: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      durationSeconds: 300,
    },
  ];
  for (const lesson of lessons) {
    const created = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(instructorToken))
      .send(lesson);
    if (created.status !== 201) {
      throw new Error(`Lesson creation failed: ${created.status}`);
    }
    lessonIds.push(created.body.data.lesson.id as string);
  }
  await publishCourseViaApi(app, instructorToken, adminToken, courseId);
  return { courseId, lessonIds };
}

export async function enrollViaApi(
  app: Express,
  studentToken: string,
  courseId: string,
): Promise<request.Response> {
  return request(app).post(`/api/v1/courses/${courseId}/enroll`).set(bearer(studentToken));
}

/** Marks one lesson completed for a student; expects a 200. */
export async function completeLessonViaApi(
  app: Express,
  studentToken: string,
  courseId: string,
  lessonId: string,
): Promise<void> {
  const response = await request(app)
    .post(`/api/v1/courses/${courseId}/lessons/${lessonId}/progress`)
    .set(bearer(studentToken))
    .send({ status: 'completed' });
  if (response.status !== 200) {
    throw new Error(`Progress update failed: ${response.status}`);
  }
}
