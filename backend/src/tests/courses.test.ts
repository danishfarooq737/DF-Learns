import mongoose from 'mongoose';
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
import { startReplSetTestMongo, stopTestMongo } from './testMongo';
import { hashPassword } from '../utils/password';

/**
 * Course Management + Curriculum Builder integration tests against a real
 * in-memory MongoDB. A single-node replica set is used because course
 * deletion runs its cascade inside a transaction.
 *
 * Every test creates fresh users with unique emails: the login rate limit
 * is 5 attempts per 15 minutes per email, so reusing one email across
 * tests would trip it.
 */

const app = createApp();

let replSet: MongoMemoryReplSet;
let userCounter = 0;

const strongPassword = 'StrongPass1';

beforeAll(async () => {
  replSet = await startReplSetTestMongo();
  await CourseModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseSectionModel.ensureIndexes();
  await LessonModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await LessonProgressModel.ensureIndexes();
}, 300_000);

afterAll(async () => {
  await stopTestMongo(replSet);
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
});

async function createTestUser(role: UserRole): Promise<{ email: string; userId: string }> {
  userCounter += 1;
  const email = `course-test-${userCounter}@example.com`;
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

let categoryCounter = 0;

async function createCategoryDirect(name?: string): Promise<string> {
  categoryCounter += 1;
  const categoryName = name === undefined ? `Test Category ${categoryCounter}` : name;
  const category = new CategoryModel({
    name: categoryName,
    slug: `${categoryName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${categoryCounter}`,
  });
  await category.save();
  return category.id as string;
}

function coursePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'React Basics',
    description: 'Learn React from zero to a working app in a weekend.',
    thumbnailUrl: 'https://cdn.example.com/thumbnails/react-basics.jpg',
    difficulty: 'beginner',
    language: 'en',
    learningObjectives: ['Build React components', 'Manage state with hooks'],
    prerequisites: ['Basic JavaScript'],
    tags: ['react', 'frontend'],
    price: 0,
    ...overrides,
  };
}

async function createCourseViaApi(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<request.Response> {
  const categoryId = await createCategoryDirect();
  return request(app)
    .post('/api/v1/courses')
    .set(bearer(token))
    .send(coursePayload({ categoryId, ...overrides }));
}

async function createPublishedCourseDirect(
  instructorId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const categoryId = await createCategoryDirect();
  const course = new CourseModel({
    title: 'Published Course',
    slug: `published-course-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
    description: 'A published course for catalog tests.',
    category: categoryId,
    instructor: instructorId,
    difficulty: 'beginner',
    language: 'en',
    learningObjectives: [],
    prerequisites: [],
    tags: [],
    price: 0,
    status: 'published',
    ...overrides,
  });
  await course.save();
  return course.id as string;
}

async function createDraftCourseViaApi(
  token: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const response = await createCourseViaApi(token, overrides);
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

describe('course creation', () => {
  it('creates a draft course with a generated slug owned by the caller', async () => {
    const { token, userId } = await loginAs('instructor');
    const response = await createCourseViaApi(token, { title: 'Learn TypeScript Deeply' });

    expect(response.status).toBe(201);
    expect(response.body.data.course.status).toBe('draft');
    expect(response.body.data.course.slug).toBe('learn-typescript-deeply');
    expect(response.body.data.course.instructor.id).toBe(userId);
    expect(response.body.data.course.lessonCount).toBe(0);
  });

  it('rejects a student, and an anonymous caller', async () => {
    const { token } = await loginAs('student');
    const studentResponse = await createCourseViaApi(token);
    expect(studentResponse.status).toBe(403);

    const categoryId = await createCategoryDirect();
    const anonymousResponse = await request(app)
      .post('/api/v1/courses')
      .send(coursePayload({ categoryId }));
    expect(anonymousResponse.status).toBe(401);
  });

  it('rejects a client-supplied instructor id (strict schema)', async () => {
    const { token } = await loginAs('instructor');
    const categoryId = await createCategoryDirect();
    const response = await request(app)
      .post('/api/v1/courses')
      .set(bearer(token))
      .send(coursePayload({ categoryId, instructor: new mongoose.Types.ObjectId().toString() }));
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 for a non-existent category', async () => {
    const { token } = await loginAs('instructor');
    const response = await request(app)
      .post('/api/v1/courses')
      .set(bearer(token))
      .send(coursePayload({ categoryId: new mongoose.Types.ObjectId().toString() }));
    expect(response.status).toBe(404);
  });

  it('generates unique slugs for duplicate titles', async () => {
    const { token } = await loginAs('instructor');
    const first = await createCourseViaApi(token, { title: 'Same Title' });
    const second = await createCourseViaApi(token, { title: 'Same Title' });
    expect(first.body.data.course.slug).toBe('same-title');
    expect(second.body.data.course.slug).toBe('same-title-2');
  });

  it('validates the payload: short title, negative price, http thumbnail', async () => {
    const { token } = await loginAs('instructor');
    const shortTitle = await createCourseViaApi(token, { title: 'AB' });
    expect(shortTitle.status).toBe(400);
    const negativePrice = await createCourseViaApi(token, { price: -5 });
    expect(negativePrice.status).toBe(400);
    const httpThumbnail = await createCourseViaApi(token, {
      thumbnailUrl: 'http://cdn.example.com/thumb.jpg',
    });
    expect(httpThumbnail.status).toBe(400);
    const badDifficulty = await createCourseViaApi(token, { difficulty: 'expert' });
    expect(badDifficulty.status).toBe(400);
  });
});

describe('public catalog', () => {
  it('lists only published courses, with pagination meta', async () => {
    const { token, userId } = await loginAs('instructor');
    await createPublishedCourseDirect(userId, { title: 'Published One', slug: 'published-one' });
    await createPublishedCourseDirect(userId, { title: 'Published Two', slug: 'published-two' });
    await createPublishedCourseDirect(userId, { title: 'Published Three', slug: 'published-three' });
    await createDraftCourseViaApi(token, { title: 'Draft One' });

    const pageOne = await request(app).get('/api/v1/courses?limit=2&page=1');
    expect(pageOne.status).toBe(200);
    expect(pageOne.body.data.courses).toHaveLength(2);
    expect(pageOne.body.data.pagination.totalItems).toBe(3);
    expect(pageOne.body.data.pagination.totalPages).toBe(2);

    const pageTwo = await request(app).get('/api/v1/courses?limit=2&page=2');
    expect(pageTwo.body.data.courses).toHaveLength(1);
  });

  it('searches by title/description text and filters by difficulty and price', async () => {
    const { userId } = await loginAs('instructor');
    await createPublishedCourseDirect(userId, {
      title: 'React Basics',
      slug: 'react-basics',
      difficulty: 'beginner',
      price: 0,
    });
    await createPublishedCourseDirect(userId, {
      title: 'Advanced Node.js',
      slug: 'advanced-node',
      difficulty: 'advanced',
      price: 49,
    });

    const search = await request(app).get('/api/v1/courses?q=react');
    expect(search.body.data.courses).toHaveLength(1);
    expect(search.body.data.courses[0].slug).toBe('react-basics');

    const difficulty = await request(app).get('/api/v1/courses?difficulty=advanced');
    expect(difficulty.body.data.courses).toHaveLength(1);

    const free = await request(app).get('/api/v1/courses?price=free');
    expect(free.body.data.courses).toHaveLength(1);
    expect(free.body.data.courses[0].price).toBe(0);

    const paid = await request(app).get('/api/v1/courses?price=paid');
    expect(paid.body.data.courses).toHaveLength(1);
    expect(paid.body.data.courses[0].price).toBe(49);
  });

  it('sorts by price ascending and returns an empty list for an unknown category', async () => {
    const { userId } = await loginAs('instructor');
    await createPublishedCourseDirect(userId, { title: 'Paid', slug: 'paid', price: 49 });
    await createPublishedCourseDirect(userId, { title: 'Free', slug: 'free', price: 0 });

    const sorted = await request(app).get('/api/v1/courses?sort=priceAsc');
    expect(sorted.body.data.courses[0].price).toBe(0);
    expect(sorted.body.data.courses[1].price).toBe(49);

    const unknownCategory = await request(app).get('/api/v1/courses?category=no-such-category');
    expect(unknownCategory.body.data.courses).toHaveLength(0);
    expect(unknownCategory.body.data.pagination.totalItems).toBe(0);
  });
});

describe('course detail visibility', () => {
  it('shows published courses to everyone', async () => {
    const { userId } = await loginAs('instructor');
    const courseId = await createPublishedCourseDirect(userId);
    const response = await request(app).get(`/api/v1/courses/${courseId}`);
    expect(response.status).toBe(200);
    expect(response.body.data.course.lessonCount).toBe(0);
  });

  it('returns 404 (not 403) for a draft to strangers, and 200 to owner and admin', async () => {
    const { token, userId } = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const courseId = await createDraftCourseViaApi(token);

    const anonymous = await request(app).get(`/api/v1/courses/${courseId}`);
    expect(anonymous.status).toBe(404);
    const stranger = await request(app).get(`/api/v1/courses/${courseId}`).set(bearer(otherInstructor.token));
    expect(stranger.status).toBe(404);

    const owner = await request(app).get(`/api/v1/courses/${courseId}`).set(bearer(token));
    expect(owner.status).toBe(200);
    expect(owner.body.data.course.instructor.id).toBe(userId);

    const adminView = await request(app).get(`/api/v1/courses/${courseId}`).set(bearer(admin.token));
    expect(adminView.status).toBe(200);
  });

  it('returns 404 for a malformed or unknown id', async () => {
    const malformed = await request(app).get('/api/v1/courses/not-an-id');
    expect(malformed.status).toBe(404);
    const unknown = await request(app).get(`/api/v1/courses/${new mongoose.Types.ObjectId()}`);
    expect(unknown.status).toBe(404);
  });
});

describe('course update', () => {
  it('lets the owner edit a draft and regenerates the slug on title change', async () => {
    const { token } = await loginAs('instructor');
    const courseId = await createDraftCourseViaApi(token, { title: 'Old Title' });

    const response = await request(app)
      .patch(`/api/v1/courses/${courseId}`)
      .set(bearer(token))
      .send({ title: 'New Title', price: 25 });
    expect(response.status).toBe(200);
    expect(response.body.data.course.slug).toBe('new-title');
    expect(response.body.data.course.price).toBe(25);
  });

  it('does not regenerate the slug for a published course', async () => {
    const { token } = await loginAs('instructor');
    const admin = await loginAs('admin');
    const courseId = await createDraftCourseViaApi(token, { title: 'Published Title' });
    await publishCourseViaApi(token, admin.token, courseId);

    const response = await request(app)
      .patch(`/api/v1/courses/${courseId}`)
      .set(bearer(token))
      .send({ title: 'Renamed After Publish' });
    expect(response.status).toBe(200);
    expect(response.body.data.course.slug).toBe('published-title');
    expect(response.body.data.course.title).toBe('Renamed After Publish');
  });

  it('blocks a non-owner instructor and a student with 403, and rejects status in the body', async () => {
    const { token } = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const student = await loginAs('student');
    const courseId = await createDraftCourseViaApi(token);

    const stranger = await request(app)
      .patch(`/api/v1/courses/${courseId}`)
      .set(bearer(otherInstructor.token))
      .send({ title: 'Hijack' });
    expect(stranger.status).toBe(403);

    const studentAttempt = await request(app)
      .patch(`/api/v1/courses/${courseId}`)
      .set(bearer(student.token))
      .send({ title: 'Hijack' });
    expect(studentAttempt.status).toBe(403);

    const statusAttempt = await request(app)
      .patch(`/api/v1/courses/${courseId}`)
      .set(bearer(token))
      .send({ status: 'published' });
    expect(statusAttempt.status).toBe(400);
  });
});

describe('approval workflow', () => {
  it('runs the full happy path draft -> submitted -> approved -> published', async () => {
    const { token } = await loginAs('instructor');
    const admin = await loginAs('admin');
    const courseId = await createDraftCourseViaApi(token);

    const submit = await request(app).post(`/api/v1/courses/${courseId}/submit`).set(bearer(token));
    expect(submit.status).toBe(200);
    expect(submit.body.data.course.status).toBe('submitted');

    const approve = await request(app).post(`/api/v1/courses/${courseId}/approve`).set(bearer(admin.token));
    expect(approve.status).toBe(200);
    expect(approve.body.data.course.status).toBe('approved');

    const publish = await request(app).post(`/api/v1/courses/${courseId}/publish`).set(bearer(token));
    expect(publish.status).toBe(200);
    expect(publish.body.data.course.status).toBe('published');

    const catalog = await request(app).get('/api/v1/courses');
    expect(catalog.body.data.courses.some((course: { id: string }) => course.id === courseId)).toBe(true);
  });

  it('rejects invalid transitions with 400', async () => {
    const { token } = await loginAs('instructor');
    const admin = await loginAs('admin');
    const courseId = await createDraftCourseViaApi(token);

    const approveDraft = await request(app).post(`/api/v1/courses/${courseId}/approve`).set(bearer(admin.token));
    expect(approveDraft.status).toBe(400);
    const publishDraft = await request(app).post(`/api/v1/courses/${courseId}/publish`).set(bearer(token));
    expect(publishDraft.status).toBe(400);

    await request(app).post(`/api/v1/courses/${courseId}/submit`).set(bearer(token));
    const doubleSubmit = await request(app).post(`/api/v1/courses/${courseId}/submit`).set(bearer(token));
    expect(doubleSubmit.status).toBe(400);
    const publishSubmitted = await request(app).post(`/api/v1/courses/${courseId}/publish`).set(bearer(token));
    expect(publishSubmitted.status).toBe(400);
  });

  it('enforces roles on transitions: instructor cannot approve, non-owner cannot submit', async () => {
    const { token } = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const admin = await loginAs('admin');
    const courseId = await createDraftCourseViaApi(token);

    const strangerSubmit = await request(app).post(`/api/v1/courses/${courseId}/submit`).set(bearer(otherInstructor.token));
    expect(strangerSubmit.status).toBe(403);

    await request(app).post(`/api/v1/courses/${courseId}/submit`).set(bearer(token));
    const instructorApprove = await request(app).post(`/api/v1/courses/${courseId}/approve`).set(bearer(token));
    expect(instructorApprove.status).toBe(403);
    const adminApprove = await request(app).post(`/api/v1/courses/${courseId}/approve`).set(bearer(admin.token));
    expect(adminApprove.status).toBe(200);
  });

  it('rejects with a reason back to draft, and requires the reason', async () => {
    const { token } = await loginAs('instructor');
    const admin = await loginAs('admin');
    const courseId = await createDraftCourseViaApi(token);
    await request(app).post(`/api/v1/courses/${courseId}/submit`).set(bearer(token));

    const noReason = await request(app)
      .post(`/api/v1/courses/${courseId}/reject`)
      .set(bearer(admin.token))
      .send({});
    expect(noReason.status).toBe(400);

    const rejected = await request(app)
      .post(`/api/v1/courses/${courseId}/reject`)
      .set(bearer(admin.token))
      .send({ reason: 'The curriculum is incomplete.' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.course.status).toBe('draft');
    expect(rejected.body.data.course.rejectionReason).toBe('The curriculum is incomplete.');
  });

  it('unpublishes back to draft and archives; archived courses cannot be submitted', async () => {
    const { token } = await loginAs('instructor');
    const admin = await loginAs('admin');
    const courseId = await createDraftCourseViaApi(token);
    await publishCourseViaApi(token, admin.token, courseId);

    const unpublish = await request(app).post(`/api/v1/courses/${courseId}/unpublish`).set(bearer(token));
    expect(unpublish.status).toBe(200);
    expect(unpublish.body.data.course.status).toBe('draft');

    const archive = await request(app).post(`/api/v1/courses/${courseId}/archive`).set(bearer(token));
    expect(archive.status).toBe(200);
    expect(archive.body.data.course.status).toBe('archived');

    const submitArchived = await request(app).post(`/api/v1/courses/${courseId}/submit`).set(bearer(token));
    expect(submitArchived.status).toBe(400);
  });
});

describe('course deletion', () => {
  it('deletes a draft with its sections and lessons in one go', async () => {
    const { token } = await loginAs('instructor');
    const courseId = await createDraftCourseViaApi(token);

    const section = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(token))
      .send({ title: 'Section One' });
    expect(section.status).toBe(201);
    const sectionId = section.body.data.section.id as string;

    const lesson = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'Lesson One', type: 'text', content: 'Hello, world.', durationSeconds: 60 });
    expect(lesson.status).toBe(201);

    const deletion = await request(app).delete(`/api/v1/courses/${courseId}`).set(bearer(token));
    expect(deletion.status).toBe(200);

    expect(await CourseModel.countDocuments({ _id: courseId })).toBe(0);
    expect(await CourseSectionModel.countDocuments({ course: courseId })).toBe(0);
    expect(await LessonModel.countDocuments({ course: courseId })).toBe(0);
  });

  it('blocks a non-owner with 403 and blocks deletion when enrollments exist with 409', async () => {
    const { token, userId } = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const courseId = await createDraftCourseViaApi(token);

    const stranger = await request(app).delete(`/api/v1/courses/${courseId}`).set(bearer(otherInstructor.token));
    expect(stranger.status).toBe(403);

    // Sprint 4 owns the Enrollment model — the guard reads it directly.
    const enrollment = new EnrollmentModel({
      student: new mongoose.Types.ObjectId(userId),
      course: new mongoose.Types.ObjectId(courseId),
      status: 'active',
    });
    await enrollment.save();

    const blocked = await request(app).delete(`/api/v1/courses/${courseId}`).set(bearer(token));
    expect(blocked.status).toBe(409);
    expect(await CourseModel.countDocuments({ _id: courseId })).toBe(1);
  });
});

describe('sections', () => {
  it('creates sections in order and rejects writes from strangers and students', async () => {
    const { token } = await loginAs('instructor');
    const otherInstructor = await loginAs('instructor');
    const student = await loginAs('student');
    const courseId = await createDraftCourseViaApi(token);

    const first = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(token))
      .send({ title: 'First' });
    expect(first.status).toBe(201);
    expect(first.body.data.section.order).toBe(0);

    const second = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(token))
      .send({ title: 'Second' });
    expect(second.body.data.section.order).toBe(1);

    const stranger = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(otherInstructor.token))
      .send({ title: 'Hijack' });
    expect(stranger.status).toBe(403);

    const studentAttempt = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(student.token))
      .send({ title: 'Hijack' });
    expect(studentAttempt.status).toBe(403);
  });

  it('updates and deletes a section (lessons go with it) and persists reorders', async () => {
    const { token } = await loginAs('instructor');
    const courseId = await createDraftCourseViaApi(token);

    const sectionIds: string[] = [];
    for (const title of ['One', 'Two', 'Three']) {
      const created = await request(app)
        .post(`/api/v1/courses/${courseId}/sections`)
        .set(bearer(token))
        .send({ title });
      expect(created.status).toBe(201);
      sectionIds.push(created.body.data.section.id as string);
    }

    const renamed = await request(app)
      .patch(`/api/v1/sections/${sectionIds[0]}`)
      .set(bearer(token))
      .send({ title: 'One Renamed' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.section.title).toBe('One Renamed');

    const lesson = await request(app)
      .post(`/api/v1/sections/${sectionIds[2]}/lessons`)
      .set(bearer(token))
      .send({ title: 'Doomed Lesson', type: 'text', content: 'Bye.', durationSeconds: 10 });
    expect(lesson.status).toBe(201);

    const deleted = await request(app)
      .delete(`/api/v1/sections/${sectionIds[2]}`)
      .set(bearer(token));
    expect(deleted.status).toBe(200);
    expect(await LessonModel.countDocuments({ section: sectionIds[2] })).toBe(0);

    const reordered = await request(app)
      .post(`/api/v1/courses/${courseId}/sections/reorder`)
      .set(bearer(token))
      .send({ sectionIds: [sectionIds[1], sectionIds[0]] });
    expect(reordered.status).toBe(200);

    const curriculum = await request(app)
      .get(`/api/v1/courses/${courseId}/curriculum`)
      .set(bearer(token));
    expect(curriculum.body.data.sections.map((section: { id: string }) => section.id)).toEqual([
      sectionIds[1],
      sectionIds[0],
    ]);
  });

  it('rejects reorder payloads that do not match the section set exactly', async () => {
    const { token } = await loginAs('instructor');
    const courseId = await createDraftCourseViaApi(token);
    const first = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(token))
      .send({ title: 'Only' });
    const onlyId = first.body.data.section.id as string;

    const missing = await request(app)
      .post(`/api/v1/courses/${courseId}/sections/reorder`)
      .set(bearer(token))
      .send({ sectionIds: [] });
    expect(missing.status).toBe(400);

    const foreign = await request(app)
      .post(`/api/v1/courses/${courseId}/sections/reorder`)
      .set(bearer(token))
      .send({ sectionIds: [onlyId, new mongoose.Types.ObjectId().toString()] });
    expect(foreign.status).toBe(400);

    const duplicate = await request(app)
      .post(`/api/v1/courses/${courseId}/sections/reorder`)
      .set(bearer(token))
      .send({ sectionIds: [onlyId, onlyId] });
    expect(duplicate.status).toBe(400);
  });
});

describe('lessons', () => {
  async function setupSection(): Promise<{ token: string; courseId: string; sectionId: string }> {
    const { token } = await loginAs('instructor');
    const courseId = await createDraftCourseViaApi(token);
    const section = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(token))
      .send({ title: 'Section' });
    return { token, courseId, sectionId: section.body.data.section.id as string };
  }

  it('creates text and video lessons; rejects unsafe or off-allowlist URLs', async () => {
    const { token, sectionId } = await setupSection();

    const text = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'Reading', type: 'text', content: 'Read this.', durationSeconds: 120 });
    expect(text.status).toBe(201);
    expect(text.body.data.lesson.order).toBe(0);

    const video = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({
        title: 'Watch',
        type: 'video',
        content: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        durationSeconds: 300,
      });
    expect(video.status).toBe(201);

    const offAllowlist = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'Bad Host', type: 'video', content: 'https://example.com/video.mp4' });
    expect(offAllowlist.status).toBe(400);

    const javascriptScheme = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'XSS', type: 'video', content: 'javascript:alert(1)' });
    expect(javascriptScheme.status).toBe(400);

    const httpVideo = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'HTTP', type: 'video', content: 'http://www.youtube.com/watch?v=abc' });
    expect(httpVideo.status).toBe(400);

    const httpResource = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'HTTP Resource', type: 'resource', content: 'http://cdn.example.com/file.pdf' });
    expect(httpResource.status).toBe(400);

    const httpsResource = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({
        title: 'PDF',
        type: 'resource',
        content: 'https://cdn.example.com/file.pdf',
        durationSeconds: 0,
      });
    expect(httpsResource.status).toBe(201);
  });

  it('validates lesson updates and persists lesson reorders', async () => {
    const { token, sectionId } = await setupSection();

    const first = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'First', type: 'text', content: 'Text.', durationSeconds: 60 });
    const firstId = first.body.data.lesson.id as string;
    const second = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'Second', type: 'text', content: 'More text.', durationSeconds: 90 });
    const secondId = second.body.data.lesson.id as string;

    const invalidChange = await request(app)
      .patch(`/api/v1/lessons/${firstId}`)
      .set(bearer(token))
      .send({ type: 'video' });
    expect(invalidChange.status).toBe(400);

    const validChange = await request(app)
      .patch(`/api/v1/lessons/${firstId}`)
      .set(bearer(token))
      .send({ title: 'First Renamed', durationSeconds: 75 });
    expect(validChange.status).toBe(200);
    expect(validChange.body.data.lesson.title).toBe('First Renamed');

    const reordered = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons/reorder`)
      .set(bearer(token))
      .send({ lessonIds: [secondId, firstId] });
    expect(reordered.status).toBe(200);

    const lessons = await LessonModel.find({ section: sectionId }).sort({ order: 1 }).lean().exec();
    expect(lessons.map((lesson) => lesson._id.toString())).toEqual([secondId, firstId]);
  });

  it('deletes a lesson and blocks a non-owner from deleting it', async () => {
    const { token, sectionId } = await setupSection();
    const otherInstructor = await loginAs('instructor');

    const created = await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'To Delete', type: 'text', content: 'Gone soon.', durationSeconds: 10 });
    const lessonId = created.body.data.lesson.id as string;

    const stranger = await request(app).delete(`/api/v1/lessons/${lessonId}`).set(bearer(otherInstructor.token));
    expect(stranger.status).toBe(403);

    const deleted = await request(app).delete(`/api/v1/lessons/${lessonId}`).set(bearer(token));
    expect(deleted.status).toBe(200);
    expect(await LessonModel.countDocuments({ _id: lessonId })).toBe(0);
  });
});

describe('curriculum and computed stats', () => {
  it('shows a content-free preview to the public and full detail to the owner', async () => {
    const { token, userId } = await loginAs('instructor');
    const courseId = await createPublishedCourseDirect(userId);

    const section = await request(app)
      .post(`/api/v1/courses/${courseId}/sections`)
      .set(bearer(token))
      .send({ title: 'Intro' });
    const sectionId = section.body.data.section.id as string;
    await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'Welcome', type: 'text', content: 'Secret body text.', durationSeconds: 120 });
    await request(app)
      .post(`/api/v1/sections/${sectionId}/lessons`)
      .set(bearer(token))
      .send({ title: 'Overview', type: 'text', content: 'More text.', durationSeconds: 60 });

    const publicPreview = await request(app).get(`/api/v1/courses/${courseId}/curriculum`);
    expect(publicPreview.status).toBe(200);
    expect(publicPreview.body.data.sections).toHaveLength(1);
    expect(publicPreview.body.data.sections[0].lessons).toHaveLength(2);
    expect(publicPreview.body.data.sections[0].lessons[0].content).toBeUndefined();

    const ownerView = await request(app)
      .get(`/api/v1/courses/${courseId}/curriculum`)
      .set(bearer(token));
    expect(ownerView.body.data.sections[0].lessons[0].content).toBe('Secret body text.');

    const detail = await request(app).get(`/api/v1/courses/${courseId}`);
    expect(detail.body.data.course.lessonCount).toBe(2);
    expect(detail.body.data.course.sectionCount).toBe(1);
    expect(detail.body.data.course.totalDurationSeconds).toBe(180);
  });

  it('returns 404 for a draft curriculum to strangers', async () => {
    const { token } = await loginAs('instructor');
    const courseId = await createDraftCourseViaApi(token);
    const anonymous = await request(app).get(`/api/v1/courses/${courseId}/curriculum`);
    expect(anonymous.status).toBe(404);
  });
});

describe('categories', () => {
  it('lists categories publicly and lets an admin create one', async () => {
    const admin = await loginAs('admin');
    const empty = await request(app).get('/api/v1/categories');
    expect(empty.status).toBe(200);
    expect(empty.body.data.categories).toHaveLength(0);

    const created = await request(app)
      .post('/api/v1/admin/categories')
      .set(bearer(admin.token))
      .send({ name: 'Data Science', description: 'ML and statistics.' });
    expect(created.status).toBe(201);
    expect(created.body.data.category.slug).toBe('data-science');

    const listed = await request(app).get('/api/v1/categories');
    expect(listed.body.data.categories).toHaveLength(1);
  });

  it('rejects duplicate names (case-insensitive) and non-admin writes', async () => {
    const admin = await loginAs('admin');
    const instructor = await loginAs('instructor');
    await request(app)
      .post('/api/v1/admin/categories')
      .set(bearer(admin.token))
      .send({ name: 'Design' });

    const duplicate = await request(app)
      .post('/api/v1/admin/categories')
      .set(bearer(admin.token))
      .send({ name: 'design' });
    expect(duplicate.status).toBe(409);

    const instructorAttempt = await request(app)
      .post('/api/v1/admin/categories')
      .set(bearer(instructor.token))
      .send({ name: 'Marketing' });
    expect(instructorAttempt.status).toBe(403);
  });

  it('blocks deleting a category that courses use, and allows deleting an unused one', async () => {
    const admin = await loginAs('admin');
    const instructor = await loginAs('instructor');
    const usedId = await createCategoryDirect('Used Category');
    // Attach a course to the used category.
    const categoryId = usedId;
    const courseResponse = await request(app)
      .post('/api/v1/courses')
      .set(bearer(instructor.token))
      .send(coursePayload({ categoryId, title: 'Uses This Category' }));
    expect(courseResponse.status).toBe(201);

    const blocked = await request(app)
      .delete(`/api/v1/admin/categories/${categoryId}`)
      .set(bearer(admin.token));
    expect(blocked.status).toBe(409);

    const unused = await request(app)
      .post('/api/v1/admin/categories')
      .set(bearer(admin.token))
      .send({ name: 'Unused' });
    const unusedId = unused.body.data.category.id as string;
    const deleted = await request(app)
      .delete(`/api/v1/admin/categories/${unusedId}`)
      .set(bearer(admin.token));
    expect(deleted.status).toBe(200);
  });
});

describe('admin course list and my courses', () => {
  it('lets an admin see all courses incl. drafts, filtered by status', async () => {
    const { token, userId } = await loginAs('instructor');
    const admin = await loginAs('admin');
    await createPublishedCourseDirect(userId, { title: 'Pub', slug: 'pub' });
    await createDraftCourseViaApi(token, { title: 'Drafty' });

    const all = await request(app).get('/api/v1/admin/courses').set(bearer(admin.token));
    expect(all.status).toBe(200);
    expect(all.body.data.pagination.totalItems).toBe(2);

    const drafts = await request(app)
      .get('/api/v1/admin/courses?status=draft')
      .set(bearer(admin.token));
    expect(drafts.body.data.pagination.totalItems).toBe(1);
    expect(drafts.body.data.courses[0].status).toBe('draft');
  });

  it('blocks instructors from the admin list and students from my courses', async () => {
    const { token } = await loginAs('instructor');
    const student = await loginAs('student');

    const instructorAttempt = await request(app)
      .get('/api/v1/admin/courses')
      .set(bearer(token));
    expect(instructorAttempt.status).toBe(403);

    const studentAttempt = await request(app).get('/api/v1/courses/my').set(bearer(student.token));
    expect(studentAttempt.status).toBe(403);
  });

  it('returns only the caller\'s courses on /courses/my', async () => {
    const firstInstructor = await loginAs('instructor');
    const secondInstructor = await loginAs('instructor');
    await createDraftCourseViaApi(firstInstructor.token, { title: 'Mine' });
    await createDraftCourseViaApi(secondInstructor.token, { title: 'Theirs' });

    const mine = await request(app).get('/api/v1/courses/my').set(bearer(firstInstructor.token));
    expect(mine.status).toBe(200);
    expect(mine.body.data.courses).toHaveLength(1);
    expect(mine.body.data.courses[0].title).toBe('Mine');
  });
});
