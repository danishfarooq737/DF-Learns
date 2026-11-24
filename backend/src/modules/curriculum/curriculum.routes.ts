import { Router } from 'express';
import { authenticate, optionalAuthenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createLesson,
  createSection,
  deleteLesson,
  deleteSection,
  getCurriculum,
  reorderLessons,
  reorderSections,
  updateLesson,
  updateSection,
} from './curriculum.controller';
import {
  createLessonSchema,
  createSectionSchema,
  reorderLessonsSchema,
  reorderSectionsSchema,
  updateLessonSchema,
  updateSectionSchema,
} from './curriculum.validators';

/**
 * Course-scoped curriculum routes, mounted under /api/v1/courses.
 * Section and lesson writes are instructor/admin only and ownership is
 * checked in the service; the curriculum read is public for published
 * courses.
 */
export const curriculumRoutes = Router();

curriculumRoutes.get(
  '/:courseId/curriculum',
  asyncHandler(optionalAuthenticate),
  asyncHandler(getCurriculum),
);

curriculumRoutes.post(
  '/:courseId/sections',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(createSectionSchema),
  asyncHandler(createSection),
);

curriculumRoutes.post(
  '/:courseId/sections/reorder',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(reorderSectionsSchema),
  asyncHandler(reorderSections),
);

/**
 * Section- and lesson-scoped routes, mounted directly under /api/v1
 * (e.g. POST /api/v1/sections/:sectionId/lessons). Keeping these out of
 * the /courses prefix matches the documented API surface.
 */
export const sectionLessonRoutes = Router();

sectionLessonRoutes.patch(
  '/sections/:sectionId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(updateSectionSchema),
  asyncHandler(updateSection),
);

sectionLessonRoutes.delete(
  '/sections/:sectionId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(deleteSection),
);

sectionLessonRoutes.post(
  '/sections/:sectionId/lessons',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(createLessonSchema),
  asyncHandler(createLesson),
);

sectionLessonRoutes.post(
  '/sections/:sectionId/lessons/reorder',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(reorderLessonsSchema),
  asyncHandler(reorderLessons),
);

sectionLessonRoutes.patch(
  '/lessons/:lessonId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  validateBody(updateLessonSchema),
  asyncHandler(updateLesson),
);

sectionLessonRoutes.delete(
  '/lessons/:lessonId',
  asyncHandler(authenticate),
  requireRole('instructor', 'admin'),
  asyncHandler(deleteLesson),
);
