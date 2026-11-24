import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import {
  createLesson as createLessonService,
  createSection as createSectionService,
  deleteLesson as deleteLessonService,
  deleteSection as deleteSectionService,
  getCourseCurriculum,
  reorderLessons as reorderLessonsService,
  reorderSections as reorderSectionsService,
  updateLesson as updateLessonService,
  updateSection as updateSectionService,
  type CurriculumViewer,
} from './curriculum.service';
import type {
  CreateLessonInput,
  CreateSectionInput,
  ReorderLessonsInput,
  ReorderSectionsInput,
  UpdateLessonInput,
  UpdateSectionInput,
} from './curriculum.validators';

/** The viewer for visibility checks: the authenticated user, or anonymous. */
function viewerFrom(request: Request): CurriculumViewer {
  const user = request.user as AuthenticatedUser | undefined;
  return user === undefined ? undefined : { id: user.id, role: user.role };
}

/** GET /api/v1/courses/:courseId/curriculum — preview or full detail. */
export async function getCurriculum(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const curriculum = await getCourseCurriculum(courseId, viewerFrom(request));
  sendSuccess(response, 200, curriculum, 'Curriculum retrieved');
}

/** POST /api/v1/courses/:courseId/sections — appends a section. */
export async function createSection(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const input = request.body as CreateSectionInput;
  const section = await createSectionService(courseId, viewerFrom(request), input);
  sendSuccess(response, 201, { section }, 'Section created');
}

/** PATCH /api/v1/sections/:sectionId — renames a section. */
export async function updateSection(request: Request, response: Response): Promise<void> {
  const sectionId = request.params.sectionId as string;
  const input = request.body as UpdateSectionInput;
  const section = await updateSectionService(sectionId, viewerFrom(request), input);
  sendSuccess(response, 200, { section }, 'Section updated');
}

/** DELETE /api/v1/sections/:sectionId — removes a section and its lessons. */
export async function deleteSection(request: Request, response: Response): Promise<void> {
  const sectionId = request.params.sectionId as string;
  const result = await deleteSectionService(sectionId, viewerFrom(request));
  sendSuccess(response, 200, result, 'Section deleted');
}

/** POST /api/v1/courses/:courseId/sections/reorder — persists section order. */
export async function reorderSections(request: Request, response: Response): Promise<void> {
  const courseId = request.params.courseId as string;
  const input = request.body as ReorderSectionsInput;
  const sections = await reorderSectionsService(courseId, viewerFrom(request), input.sectionIds);
  sendSuccess(response, 200, { sections }, 'Sections reordered');
}

/** POST /api/v1/sections/:sectionId/lessons — appends a lesson. */
export async function createLesson(request: Request, response: Response): Promise<void> {
  const sectionId = request.params.sectionId as string;
  const input = request.body as CreateLessonInput;
  const lesson = await createLessonService(sectionId, viewerFrom(request), input);
  sendSuccess(response, 201, { lesson }, 'Lesson created');
}

/** PATCH /api/v1/lessons/:lessonId — edits a lesson. */
export async function updateLesson(request: Request, response: Response): Promise<void> {
  const lessonId = request.params.lessonId as string;
  const input = request.body as UpdateLessonInput;
  const lesson = await updateLessonService(lessonId, viewerFrom(request), input);
  sendSuccess(response, 200, { lesson }, 'Lesson updated');
}

/** DELETE /api/v1/lessons/:lessonId — removes a lesson. */
export async function deleteLesson(request: Request, response: Response): Promise<void> {
  const lessonId = request.params.lessonId as string;
  const result = await deleteLessonService(lessonId, viewerFrom(request));
  sendSuccess(response, 200, result, 'Lesson deleted');
}

/** POST /api/v1/sections/:sectionId/lessons/reorder — persists lesson order. */
export async function reorderLessons(request: Request, response: Response): Promise<void> {
  const sectionId = request.params.sectionId as string;
  const input = request.body as ReorderLessonsInput;
  const lessons = await reorderLessonsService(sectionId, viewerFrom(request), input.lessonIds);
  sendSuccess(response, 200, { lessons }, 'Lessons reordered');
}
