import express, { type Express } from 'express';
import mongoose from 'mongoose';
import { type MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { errorHandler } from '../middleware/errorHandler';
import { notFound } from '../middleware/notFound';
import { requestId } from '../middleware/requestId';
import { CategoryModel } from '../modules/categories/category.model';
import { CourseModel } from '../modules/courses/course.model';
import { CourseSectionModel } from '../modules/curriculum/section.model';
import { LessonModel } from '../modules/curriculum/lesson.model';
import { EnrollmentModel } from '../modules/enrollments/enrollment.model';
import { ForumPostModel, ForumThreadModel } from '../modules/forum/forum.model';
import { forumRoutes } from '../modules/forum/forum.routes';
import {
  GamificationEventModel,
  UserPointsModel,
} from '../modules/gamification/gamification.model';
import { gamificationRoutes } from '../modules/gamification/gamification.routes';
import {
  getLeaderboard,
  getMySummary,
  recordLessonCompleted,
  recordQuizPassed,
} from '../modules/gamification/gamification.service';
import { LessonNoteModel, LessonBookmarkModel } from '../modules/notes/notes.model';
import { notesRoutes } from '../modules/notes/notes.routes';
import { LessonProgressModel } from '../modules/progress/lessonProgress.model';
import { RefreshTokenModel } from '../modules/auth/refreshToken.model';
import { UserModel } from '../modules/users/user.model';
import { startStandaloneTestMongo, stopTestMongo } from './testMongo';
import {
  bearer,
  createPublishedCourseWithLessons,
  enrollViaApi,
  loginAs,
} from './helpers';

/**
 * Engagement-group integration tests (forum, gamification, notes &
 * bookmarks) against a real in-memory MongoDB.
 *
 * NOTE: app.ts is owned by the coordinator, so these tests mount the
 * new routers on a test-only Express app at exactly the paths the
 * coordinator will mount them at: forum under /api/v1/courses,
 * gamification under /api/v1/gamification, notes under /api/v1.
 */

function createEngagementTestApp(): Express {
  const app = express();
  app.use(express.json());
  app.use(requestId);
  app.use('/api/v1/courses', forumRoutes);
  app.use('/api/v1/gamification', gamificationRoutes);
  app.use('/api/v1', notesRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

const app = createEngagementTestApp();

/** The full app, used only to set up courses/enrollments via the
 *  existing routes (the engagement test app mounts just the new routers). */
const fullApp = createApp();

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await startStandaloneTestMongo();
  await CourseModel.ensureIndexes();
  await CategoryModel.ensureIndexes();
  await CourseSectionModel.ensureIndexes();
  await LessonModel.ensureIndexes();
  await EnrollmentModel.ensureIndexes();
  await LessonProgressModel.ensureIndexes();
  await ForumThreadModel.ensureIndexes();
  await ForumPostModel.ensureIndexes();
  await UserPointsModel.ensureIndexes();
  await GamificationEventModel.ensureIndexes();
  await LessonNoteModel.ensureIndexes();
  await LessonBookmarkModel.ensureIndexes();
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
  await ForumThreadModel.deleteMany({});
  await ForumPostModel.deleteMany({});
  await UserPointsModel.deleteMany({});
  await GamificationEventModel.deleteMany({});
  await LessonNoteModel.deleteMany({});
  await LessonBookmarkModel.deleteMany({});
});

async function enrolledCourse(): Promise<{
  courseId: string;
  lessonIds: string[];
  instructorToken: string;
  studentToken: string;
  studentId: string;
}> {
  const instructor = await loginAs(fullApp, 'instructor');
  const admin = await loginAs(fullApp, 'admin');
  const student = await loginAs(fullApp, 'student');
  const { courseId, lessonIds } = await createPublishedCourseWithLessons(
    fullApp,
    instructor.token,
    admin.token,
  );
  expect((await enrollViaApi(fullApp, student.token, courseId)).status).toBe(201);
  return {
    courseId,
    lessonIds,
    instructorToken: instructor.token,
    studentToken: student.token,
    studentId: student.userId,
  };
}

describe('forum', () => {
  it('lets an enrolled student ask, the instructor answer, and a student reply', async () => {
    const { courseId, instructorToken, studentToken } = await enrolledCourse();

    const created = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads`)
      .set(bearer(studentToken))
      .send({ title: 'How do hooks work?', body: 'I am stuck on useEffect.' });
    expect(created.status).toBe(201);
    const threadId = created.body.data.thread.id as string;
    expect(created.body.data.thread.replyCount).toBe(0);

    const listed = await request(app)
      .get(`/api/v1/courses/${courseId}/forum/threads`)
      .set(bearer(studentToken));
    expect(listed.status).toBe(200);
    expect(listed.body.data.threads).toHaveLength(1);
    expect(listed.body.data.threads[0].title).toBe('How do hooks work?');

    const answer = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads/${threadId}/posts`)
      .set(bearer(instructorToken))
      .send({ body: 'Think of useEffect as a side-effect hook.' });
    expect(answer.status).toBe(201);
    const answerId = answer.body.data.post.id as string;

    const reply = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads/${threadId}/posts`)
      .set(bearer(studentToken))
      .send({ body: 'That helps, thanks!', parentPostId: answerId });
    expect(reply.status).toBe(201);
    expect(reply.body.data.post.parentPostId).toBe(answerId);

    const detail = await request(app)
      .get(`/api/v1/courses/${courseId}/forum/threads/${threadId}`)
      .set(bearer(studentToken));
    expect(detail.status).toBe(200);
    expect(detail.body.data.posts).toHaveLength(2);
    expect(detail.body.data.thread.replyCount).toBe(2);
  });

  it('blocks strangers, locks threads, and enforces delete rules', async () => {
    const { courseId, instructorToken, studentToken } = await enrolledCourse();
    const outsider = await loginAs(fullApp, 'student');
    const otherStudent = await loginAs(fullApp, 'student');
    expect((await enrollViaApi(fullApp, otherStudent.token, courseId)).status).toBe(201);

    const strangerList = await request(app)
      .get(`/api/v1/courses/${courseId}/forum/threads`)
      .set(bearer(outsider.token));
    expect(strangerList.status).toBe(403);

    const created = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads`)
      .set(bearer(studentToken))
      .send({ title: 'Lock me', body: 'Please lock this thread.' });
    const threadId = created.body.data.thread.id as string;

    const studentLock = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads/${threadId}/lock`)
      .set(bearer(studentToken))
      .send({ isLocked: true });
    expect(studentLock.status).toBe(403);

    const locked = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads/${threadId}/lock`)
      .set(bearer(instructorToken))
      .send({ isLocked: true });
    expect(locked.status).toBe(200);
    expect(locked.body.data.thread.isLocked).toBe(true);

    const blockedPost = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads/${threadId}/posts`)
      .set(bearer(studentToken))
      .send({ body: 'Too late.' });
    expect(blockedPost.status).toBe(409);

    const otherDelete = await request(app)
      .delete(`/api/v1/courses/${courseId}/forum/threads/${threadId}`)
      .set(bearer(otherStudent.token));
    expect(otherDelete.status).toBe(403);

    const unlocked = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads/${threadId}/lock`)
      .set(bearer(instructorToken))
      .send({ isLocked: false });
    expect(unlocked.status).toBe(200);

    const instructorDelete = await request(app)
      .delete(`/api/v1/courses/${courseId}/forum/threads/${threadId}`)
      .set(bearer(instructorToken));
    expect(instructorDelete.status).toBe(200);
    expect(await ForumThreadModel.countDocuments({})).toBe(0);
  });

  it('lets a student delete their own post but not another student’s post', async () => {
    const { courseId, studentToken } = await enrolledCourse();
    const otherStudent = await loginAs(fullApp, 'student');
    expect((await enrollViaApi(fullApp, otherStudent.token, courseId)).status).toBe(201);

    const created = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads`)
      .set(bearer(studentToken))
      .send({ title: 'Delete rules', body: 'Who can delete what?' });
    const threadId = created.body.data.thread.id as string;
    const post = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads/${threadId}/posts`)
      .set(bearer(studentToken))
      .send({ body: 'My own answer.' });
    const postId = post.body.data.post.id as string;

    const otherDelete = await request(app)
      .delete(`/api/v1/courses/${courseId}/forum/threads/${threadId}/posts/${postId}`)
      .set(bearer(otherStudent.token));
    expect(otherDelete.status).toBe(403);

    const ownDelete = await request(app)
      .delete(`/api/v1/courses/${courseId}/forum/threads/${threadId}/posts/${postId}`)
      .set(bearer(studentToken));
    expect(ownDelete.status).toBe(200);
    expect(await ForumPostModel.countDocuments({})).toBe(0);
  });

  it('rejects invalid input and unknown ids', async () => {
    const { courseId, studentToken } = await enrolledCourse();
    const emptyTitle = await request(app)
      .post(`/api/v1/courses/${courseId}/forum/threads`)
      .set(bearer(studentToken))
      .send({ title: '', body: 'No title.' });
    expect(emptyTitle.status).toBe(400);
    expect(emptyTitle.body.error.code).toBe('VALIDATION_ERROR');

    const bogusCourse = new mongoose.Types.ObjectId().toString();
    const missing = await request(app)
      .get(`/api/v1/courses/${bogusCourse}/forum/threads`)
      .set(bearer(studentToken));
    expect(missing.status).toBe(404);

    const anonymous = await request(app).get(`/api/v1/courses/${courseId}/forum/threads`);
    expect(anonymous.status).toBe(401);
  });
});

describe('gamification', () => {
  it('awards 10 points per lesson and 20 per quiz pass, idempotently', async () => {
    const student = await loginAs(fullApp, 'student');
    const courseId = new mongoose.Types.ObjectId().toString();
    const lessonId = new mongoose.Types.ObjectId().toString();
    const attemptId = new mongoose.Types.ObjectId().toString();
    const quizId = new mongoose.Types.ObjectId().toString();

    const first = await recordLessonCompleted(student.userId, courseId, lessonId);
    expect(first.points).toBe(10);
    expect(first.lessonsCompletedCount).toBe(1);
    expect(first.badges).toContain('first_lesson');

    const repeated = await recordLessonCompleted(student.userId, courseId, lessonId);
    expect(repeated.points).toBe(10);
    expect(repeated.lessonsCompletedCount).toBe(1);
    expect(await GamificationEventModel.countDocuments({})).toBe(1);

    const failed = await recordQuizPassed(student.userId, courseId, quizId, attemptId, 40, 60);
    expect(failed).toBeNull();
    const afterFail = await getMySummary(student.userId);
    expect(afterFail.points).toBe(10);

    const passed = await recordQuizPassed(student.userId, courseId, quizId, attemptId, 80, 60);
    expect(passed?.points).toBe(30);
    expect(passed?.quizzesPassedCount).toBe(1);
    expect(passed?.badges).toContain('first_quiz');

    const repeatedPass = await recordQuizPassed(
      student.userId,
      courseId,
      quizId,
      attemptId,
      80,
      60,
    );
    expect(repeatedPass?.points).toBe(30);
    expect(await GamificationEventModel.countDocuments({})).toBe(2);
  });

  it('tracks streaks across days and awards the 7-day badge', async () => {
    const student = await loginAs(fullApp, 'student');
    const courseId = new mongoose.Types.ObjectId().toString();
    const startDay = new Date('2026-11-20T10:00:00.000Z');

    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const activityDay = new Date(startDay.getTime() + dayOffset * 24 * 60 * 60 * 1000);
      const lessonId = new mongoose.Types.ObjectId().toString();
      const summary = await recordLessonCompleted(
        student.userId,
        courseId,
        lessonId,
        activityDay,
      );
      expect(summary.currentStreak).toBe(dayOffset + 1);
    }
    const afterWeek = await getMySummary(student.userId);
    expect(afterWeek.currentStreak).toBe(7);
    expect(afterWeek.longestStreak).toBe(7);
    expect(afterWeek.badges).toContain('streak_7');
    expect(afterWeek.points).toBe(70);

    const sameDay = await recordLessonCompleted(
      student.userId,
      courseId,
      new mongoose.Types.ObjectId().toString(),
      new Date('2026-11-26T15:00:00.000Z'),
    );
    expect(sameDay.currentStreak).toBe(7);

    const afterGap = await recordLessonCompleted(
      student.userId,
      courseId,
      new mongoose.Types.ObjectId().toString(),
      new Date('2026-11-28T10:00:00.000Z'),
    );
    expect(afterGap.currentStreak).toBe(1);
    expect(afterGap.longestStreak).toBe(7);
  });

  it('serves the leaderboard in points order and a zero summary for new users', async () => {
    const firstStudent = await loginAs(fullApp, 'student');
    const secondStudent = await loginAs(fullApp, 'student');
    const freshStudent = await loginAs(fullApp, 'student');
    const courseId = new mongoose.Types.ObjectId().toString();

    await recordLessonCompleted(
      firstStudent.userId,
      courseId,
      new mongoose.Types.ObjectId().toString(),
    );
    await recordLessonCompleted(
      secondStudent.userId,
      courseId,
      new mongoose.Types.ObjectId().toString(),
    );
    await recordLessonCompleted(
      secondStudent.userId,
      courseId,
      new mongoose.Types.ObjectId().toString(),
    );

    const leaderboard = await getLeaderboard(10);
    expect(leaderboard).toHaveLength(2);
    expect(leaderboard[0]?.points).toBe(20);
    expect(leaderboard[0]?.rank).toBe(1);
    expect(leaderboard[1]?.points).toBe(10);
    expect(leaderboard[1]?.rank).toBe(2);

    const myResponse = await request(app)
      .get('/api/v1/gamification/my')
      .set(bearer(freshStudent.token));
    expect(myResponse.status).toBe(200);
    expect(myResponse.body.data.summary.points).toBe(0);
    expect(myResponse.body.data.summary.badges).toEqual([]);

    const leaderboardResponse = await request(app)
      .get('/api/v1/gamification/leaderboard?limit=10')
      .set(bearer(freshStudent.token));
    expect(leaderboardResponse.status).toBe(200);
    expect(leaderboardResponse.body.data.leaderboard).toHaveLength(2);
    expect(leaderboardResponse.body.data.leaderboard[0].points).toBe(20);

    const anonymous = await request(app).get('/api/v1/gamification/my');
    expect(anonymous.status).toBe(401);

    const badLimit = await request(app)
      .get('/api/v1/gamification/leaderboard?limit=100')
      .set(bearer(freshStudent.token));
    expect(badLimit.status).toBe(400);
  });
});

describe('notes and bookmarks', () => {
  it('writes, reads, updates and deletes a personal note per lesson', async () => {
    const { courseId, lessonIds, studentToken } = await enrolledCourse();
    const lessonId = lessonIds[0] as string;

    const missing = await request(app)
      .get(`/api/v1/lessons/${lessonId}/notes`)
      .set(bearer(studentToken));
    expect(missing.status).toBe(404);

    const created = await request(app)
      .post(`/api/v1/lessons/${lessonId}/notes`)
      .set(bearer(studentToken))
      .send({ content: 'Remember the hook rules.', courseId });
    expect(created.status).toBe(201);
    const noteId = created.body.data.note.id as string;
    expect(created.body.data.note.content).toBe('Remember the hook rules.');

    const replaced = await request(app)
      .post(`/api/v1/lessons/${lessonId}/notes`)
      .set(bearer(studentToken))
      .send({ content: 'Updated note.', courseId });
    expect(replaced.status).toBe(200);
    expect(replaced.body.data.note.id).toBe(noteId);
    expect(replaced.body.data.note.content).toBe('Updated note.');
    expect(await LessonNoteModel.countDocuments({})).toBe(1);

    const updated = await request(app)
      .put(`/api/v1/notes/${noteId}`)
      .set(bearer(studentToken))
      .send({ content: 'Final wording.' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.note.content).toBe('Final wording.');

    const listed = await request(app)
      .get('/api/v1/notes/my')
      .set(bearer(studentToken));
    expect(listed.status).toBe(200);
    expect(listed.body.data.notes).toHaveLength(1);

    const deleted = await request(app)
      .delete(`/api/v1/notes/${noteId}`)
      .set(bearer(studentToken));
    expect(deleted.status).toBe(200);
    const gone = await request(app)
      .get(`/api/v1/lessons/${lessonId}/notes`)
      .set(bearer(studentToken));
    expect(gone.status).toBe(404);
  });

  it('keeps notes private: another student sees nothing and cannot edit or delete', async () => {
    const { courseId, lessonIds, studentToken } = await enrolledCourse();
    const otherStudent = await loginAs(fullApp, 'student');
    const lessonId = lessonIds[0] as string;

    const created = await request(app)
      .post(`/api/v1/lessons/${lessonId}/notes`)
      .set(bearer(studentToken))
      .send({ content: 'Private note.', courseId });
    const noteId = created.body.data.note.id as string;

    const strangerGet = await request(app)
      .get(`/api/v1/lessons/${lessonId}/notes`)
      .set(bearer(otherStudent.token));
    expect(strangerGet.status).toBe(404);

    const strangerUpdate = await request(app)
      .put(`/api/v1/notes/${noteId}`)
      .set(bearer(otherStudent.token))
      .send({ content: 'Hijacked.' });
    expect(strangerUpdate.status).toBe(404);

    const strangerDelete = await request(app)
      .delete(`/api/v1/notes/${noteId}`)
      .set(bearer(otherStudent.token));
    expect(strangerDelete.status).toBe(404);

    const strangerList = await request(app)
      .get('/api/v1/notes/my')
      .set(bearer(otherStudent.token));
    expect(strangerList.body.data.notes).toHaveLength(0);

    const stored = await LessonNoteModel.findById(noteId).exec();
    expect(stored?.content).toBe('Private note.');
  });

  it('adds, lists and removes bookmarks, and rejects duplicates', async () => {
    const { courseId, lessonIds, studentToken } = await enrolledCourse();
    const lessonId = lessonIds[0] as string;
    const otherLessonId = lessonIds[1] as string;

    const before = await request(app)
      .get(`/api/v1/lessons/${lessonId}/bookmarks`)
      .set(bearer(studentToken));
    expect(before.body.data.bookmarked).toBe(false);

    const added = await request(app)
      .post(`/api/v1/lessons/${lessonId}/bookmarks`)
      .set(bearer(studentToken))
      .send({ courseId });
    expect(added.status).toBe(201);

    const duplicate = await request(app)
      .post(`/api/v1/lessons/${lessonId}/bookmarks`)
      .set(bearer(studentToken))
      .send({ courseId });
    expect(duplicate.status).toBe(409);

    const second = await request(app)
      .post(`/api/v1/lessons/${otherLessonId}/bookmarks`)
      .set(bearer(studentToken))
      .send({ courseId });
    expect(second.status).toBe(201);

    const listed = await request(app)
      .get('/api/v1/bookmarks/my')
      .set(bearer(studentToken));
    expect(listed.status).toBe(200);
    expect(listed.body.data.bookmarks).toHaveLength(2);

    const removed = await request(app)
      .delete(`/api/v1/lessons/${lessonId}/bookmarks`)
      .set(bearer(studentToken));
    expect(removed.status).toBe(200);

    const after = await request(app)
      .get(`/api/v1/lessons/${lessonId}/bookmarks`)
      .set(bearer(studentToken));
    expect(after.body.data.bookmarked).toBe(false);

    const removeMissing = await request(app)
      .delete(`/api/v1/lessons/${lessonId}/bookmarks`)
      .set(bearer(studentToken));
    expect(removeMissing.status).toBe(404);
  });

  it('rejects invalid note and bookmark input', async () => {
    const { courseId, lessonIds, studentToken } = await enrolledCourse();
    const lessonId = lessonIds[0] as string;

    const emptyContent = await request(app)
      .post(`/api/v1/lessons/${lessonId}/notes`)
      .set(bearer(studentToken))
      .send({ content: '   ', courseId });
    expect(emptyContent.status).toBe(400);

    const bogusLesson = new mongoose.Types.ObjectId().toString();
    const missingLesson = await request(app)
      .post(`/api/v1/lessons/${bogusLesson}/notes`)
      .set(bearer(studentToken))
      .send({ content: 'Nowhere.', courseId });
    expect(missingLesson.status).toBe(404);

    const anonymous = await request(app).get('/api/v1/notes/my');
    expect(anonymous.status).toBe(401);
  });
});
