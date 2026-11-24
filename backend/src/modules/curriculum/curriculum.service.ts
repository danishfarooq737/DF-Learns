import mongoose from 'mongoose';
import { badRequestError, forbiddenError, notFoundError } from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import { withTransaction } from '../../utils/transaction';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import { findCourseById } from '../courses/course.repository';
import type { CourseDocument } from '../courses/course.model';
import {
  createLesson as createLessonRecord,
  deleteLessonById,
  deleteLessonsForCourse,
  deleteLessonsForSection,
  findLessonById,
  listLessonsForSection,
  saveLesson,
  setLessonOrders,
  findMaxLessonOrder,
} from './lesson.repository';
import {
  createSection as createSectionRecord,
  deleteSectionById,
  deleteSectionsForCourse,
  findMaxSectionOrder,
  findSectionById,
  listSectionsForCourse,
  saveSection,
  setSectionOrders,
} from './section.repository';
import { toLessonView, isAllowedVideoHost, type LessonDocument, type LessonView } from './lesson.model';
import {
  deleteProgressForLesson,
  deleteProgressForLessons,
} from '../progress/lessonProgress.repository';
import type { CourseSectionDocument } from './section.model';
import type {
  CreateLessonInput,
  CreateSectionInput,
  UpdateLessonInput,
  UpdateSectionInput,
} from './curriculum.validators';

/** A viewer: the authenticated user, or undefined for anonymous requests. */
export type CurriculumViewer = Pick<AuthenticatedUser, 'id' | 'role'> | undefined;

export interface CurriculumSectionView {
  id: string;
  title: string;
  order: number;
  lessonCount: number;
  totalDurationSeconds: number;
  lessons: LessonView[];
  createdAt: string;
  updatedAt: string;
}

export interface CurriculumView {
  course: { id: string; title: string; slug: string; status: string };
  sections: CurriculumSectionView[];
}

/** Loads a course document or 404s. */
async function loadCourseOrThrow(courseId: string): Promise<CourseDocument> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null) {
    throw notFoundError('Course');
  }
  return course;
}

/** Loads a section or 404s. */
async function loadSectionOrThrow(sectionId: string): Promise<CourseSectionDocument> {
  const section = await findSectionById(assertObjectId(sectionId, 'Section'));
  if (section === null) {
    throw notFoundError('Section');
  }
  return section;
}

/** Loads a lesson or 404s. */
async function loadLessonOrThrow(lessonId: string): Promise<LessonDocument> {
  const lesson = await findLessonById(assertObjectId(lessonId, 'Lesson'));
  if (lesson === null) {
    throw notFoundError('Lesson');
  }
  return lesson;
}

/**
 * Ownership gate shared by every curriculum write: admins may touch any
 * course; an instructor may only touch their own. Students never reach
 * here (routes enforce instructor/admin roles first).
 */
function assertCurriculumOwnership(course: CourseDocument, viewer: CurriculumViewer): void {
  if (viewer === undefined) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  if (viewer.role === 'admin') {
    return;
  }
  if (course.instructor.toString() !== viewer.id) {
    throw forbiddenError('You do not have permission to perform this action');
  }
}

/** True when the viewer may see a non-published course's curriculum. */
function canViewUnpublishedCurriculum(
  course: CourseDocument,
  viewer: CurriculumViewer,
): boolean {
  if (viewer === undefined) {
    return false;
  }
  return viewer.role === 'admin' || course.instructor.toString() === viewer.id;
}

/**
 * Validates a lesson's (type, content) pair server-side (defense in
 * depth — the Zod validators already check this, but services never trust
 * the shape they were handed without re-checking merged values).
 */
function assertLessonContentValid(type: string, content: string): void {
  if (type === 'video') {
    let videoUrl: URL;
    try {
      videoUrl = new URL(content);
    } catch {
      throw badRequestError('Video lessons must link to an https YouTube or Vimeo URL');
    }
    if (videoUrl.protocol !== 'https:' || !isAllowedVideoHost(videoUrl.hostname)) {
      throw badRequestError('Video lessons must link to an https YouTube or Vimeo URL');
    }
    return;
  }
  if (type === 'resource' || type === 'external') {
    let resourceUrl: URL;
    try {
      resourceUrl = new URL(content);
    } catch {
      throw badRequestError('Content must be an https URL');
    }
    if (resourceUrl.protocol !== 'https:') {
      throw badRequestError('Content must be an https URL');
    }
  }
}

function toSectionView(
  section: CourseSectionDocument,
  lessons: LessonView[],
): CurriculumSectionView {
  const totalDurationSeconds = lessons.reduce(
    (total, lesson) => total + lesson.durationSeconds,
    0,
  );
  return {
    id: section.id as string,
    title: section.title,
    order: section.order,
    lessonCount: lessons.length,
    totalDurationSeconds,
    lessons,
    createdAt: section.createdAt.toISOString(),
    updatedAt: section.updatedAt.toISOString(),
  };
}

/**
 * GET /courses/:courseId/curriculum — the public preview for published
 * courses shows structure only (no lesson content); the owner instructor
 * or an admin sees the full detail including content. Unpublished
 * curricula are 404s to strangers.
 */
export async function getCourseCurriculum(
  courseId: string,
  viewer: CurriculumViewer,
): Promise<CurriculumView> {
  const course = await loadCourseOrThrow(courseId);
  const includeContent = canViewUnpublishedCurriculum(course, viewer);
  if (course.status !== 'published' && !includeContent) {
    throw notFoundError('Course');
  }
  const sections = await listSectionsForCourse(course.id as string);
  const sectionViews: CurriculumSectionView[] = [];
  for (const section of sections) {
    const lessons = await listLessonsForSection(section.id as string);
    const lessonViews = lessons.map((lesson) => toLessonView(lesson, includeContent));
    sectionViews.push(toSectionView(section, lessonViews));
  }
  return {
    course: {
      id: course.id as string,
      title: course.title,
      slug: course.slug,
      status: course.status,
    },
    sections: sectionViews,
  };
}

/** POST /courses/:courseId/sections — appends a section at the end. */
export async function createSection(
  courseId: string,
  viewer: CurriculumViewer,
  input: CreateSectionInput,
): Promise<CurriculumSectionView> {
  const course = await loadCourseOrThrow(courseId);
  assertCurriculumOwnership(course, viewer);
  const nextOrder = (await findMaxSectionOrder(course.id as string)) + 1;
  const section = await createSectionRecord({
    course: new mongoose.Types.ObjectId(course.id as string),
    title: input.title,
    order: nextOrder,
  });
  return toSectionView(section, []);
}

/** PATCH /sections/:sectionId — renames a section. */
export async function updateSection(
  sectionId: string,
  viewer: CurriculumViewer,
  input: UpdateSectionInput,
): Promise<CurriculumSectionView> {
  const section = await loadSectionOrThrow(sectionId);
  const course = await loadCourseOrThrow(section.course.toString());
  assertCurriculumOwnership(course, viewer);
  if (input.title !== undefined) {
    section.title = input.title;
  }
  await saveSection(section);
  const lessons = await listLessonsForSection(section.id as string);
  return toSectionView(
    section,
    lessons.map((lesson) => toLessonView(lesson, true)),
  );
}

/** DELETE /sections/:sectionId — removes the section, its lessons and their progress. */
export async function deleteSection(
  sectionId: string,
  viewer: CurriculumViewer,
): Promise<{ deleted: boolean }> {
  const section = await loadSectionOrThrow(sectionId);
  const course = await loadCourseOrThrow(section.course.toString());
  assertCurriculumOwnership(course, viewer);
  const lessons = await listLessonsForSection(section.id as string);
  const lessonIds = lessons.map((lesson) => lesson.id as string);
  await withTransaction(async (session) => {
    await deleteLessonsForSection(section.id as string, session);
    await deleteProgressForLessons(lessonIds, session);
    await deleteSectionById(section.id as string, session);
  });
  return { deleted: true };
}

/**
 * POST /courses/:courseId/sections/reorder — persists a new section
 * order. The id list must contain exactly the course's sections (same
 * set, no duplicates, no strangers) or the request is rejected.
 */
export async function reorderSections(
  courseId: string,
  viewer: CurriculumViewer,
  sectionIds: string[],
): Promise<CurriculumSectionView[]> {
  const course = await loadCourseOrThrow(courseId);
  assertCurriculumOwnership(course, viewer);
  const existingSections = await listSectionsForCourse(course.id as string);
  const existingIds = new Set(existingSections.map((section) => section.id as string));
  const requestedIds = new Set(sectionIds);
  if (existingIds.size !== requestedIds.size) {
    throw badRequestError('The reorder list must contain exactly the course sections');
  }
  for (const sectionId of requestedIds) {
    if (!existingIds.has(sectionId)) {
      throw badRequestError('The reorder list must contain exactly the course sections');
    }
  }
  await setSectionOrders(sectionIds);
  const reorderedSections = await listSectionsForCourse(course.id as string);
  const sectionViews: CurriculumSectionView[] = [];
  for (const section of reorderedSections) {
    const lessons = await listLessonsForSection(section.id as string);
    sectionViews.push(
      toSectionView(
        section,
        lessons.map((lesson) => toLessonView(lesson, true)),
      ),
    );
  }
  return sectionViews;
}

/** POST /sections/:sectionId/lessons — appends a lesson at the end. */
export async function createLesson(
  sectionId: string,
  viewer: CurriculumViewer,
  input: CreateLessonInput,
): Promise<LessonView> {
  const section = await loadSectionOrThrow(sectionId);
  const course = await loadCourseOrThrow(section.course.toString());
  assertCurriculumOwnership(course, viewer);
  assertLessonContentValid(input.type, input.content);
  const nextOrder = (await findMaxLessonOrder(section.id as string)) + 1;
  const lesson = await createLessonRecord({
    course: new mongoose.Types.ObjectId(course.id as string),
    section: new mongoose.Types.ObjectId(section.id as string),
    title: input.title,
    description: input.description,
    type: input.type,
    content: input.content,
    durationSeconds: input.durationSeconds,
    order: nextOrder,
  });
  return toLessonView(lesson, true);
}

/** PATCH /lessons/:lessonId — edits a lesson (re-validates merged content). */
export async function updateLesson(
  lessonId: string,
  viewer: CurriculumViewer,
  input: UpdateLessonInput,
): Promise<LessonView> {
  const lesson = await loadLessonOrThrow(lessonId);
  const course = await loadCourseOrThrow(lesson.course.toString());
  assertCurriculumOwnership(course, viewer);
  const mergedType = input.type ?? lesson.type;
  const mergedContent = input.content ?? lesson.content;
  assertLessonContentValid(mergedType, mergedContent);
  if (input.title !== undefined) {
    lesson.title = input.title;
  }
  if (input.description !== undefined) {
    lesson.description = input.description;
  }
  if (input.type !== undefined) {
    lesson.type = input.type;
  }
  if (input.content !== undefined) {
    lesson.content = input.content;
  }
  if (input.durationSeconds !== undefined) {
    lesson.durationSeconds = input.durationSeconds;
  }
  await saveLesson(lesson);
  return toLessonView(lesson, true);
}

/** DELETE /lessons/:lessonId — removes one lesson and its progress rows. */
export async function deleteLesson(
  lessonId: string,
  viewer: CurriculumViewer,
): Promise<{ deleted: boolean }> {
  const lesson = await loadLessonOrThrow(lessonId);
  const course = await loadCourseOrThrow(lesson.course.toString());
  assertCurriculumOwnership(course, viewer);
  await deleteLessonById(lesson.id as string);
  await deleteProgressForLesson(lesson.id as string);
  return { deleted: true };
}

/**
 * POST /sections/:sectionId/lessons/reorder — persists a new lesson
 * order inside one section. Same set-equality rule as section reorder.
 */
export async function reorderLessons(
  sectionId: string,
  viewer: CurriculumViewer,
  lessonIds: string[],
): Promise<LessonView[]> {
  const section = await loadSectionOrThrow(sectionId);
  const course = await loadCourseOrThrow(section.course.toString());
  assertCurriculumOwnership(course, viewer);
  const existingLessons = await listLessonsForSection(section.id as string);
  const existingIds = new Set(existingLessons.map((lesson) => lesson.id as string));
  const requestedIds = new Set(lessonIds);
  if (existingIds.size !== requestedIds.size) {
    throw badRequestError('The reorder list must contain exactly the section lessons');
  }
  for (const lessonId of requestedIds) {
    if (!existingIds.has(lessonId)) {
      throw badRequestError('The reorder list must contain exactly the section lessons');
    }
  }
  await setLessonOrders(lessonIds);
  const reorderedLessons = await listLessonsForSection(section.id as string);
  return reorderedLessons.map((lesson) => toLessonView(lesson, true));
}

/**
 * Deletes every section and lesson of a course. Used by the course
 * delete cascade (inside its transaction) — not exposed as an endpoint.
 */
export async function deleteCurriculumForCourse(
  courseId: string,
  session: mongoose.ClientSession,
): Promise<void> {
  await deleteLessonsForCourse(courseId, session);
  await deleteSectionsForCourse(courseId, session);
}
