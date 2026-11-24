import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireRole } from '../../middleware/requireRole';
import { validateBody } from '../../middleware/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  createCategory,
  deleteCategory,
  listAdminCategoryList,
  listCategories,
  updateCategory,
} from './category.controller';
import { createCategorySchema, updateCategorySchema } from './category.validators';

export const categoryRoutes = Router();

/** GET /api/v1/categories — the public category list. */
categoryRoutes.get('/', asyncHandler(listCategories));

/** Admin category management, mounted under /api/v1/admin/categories. */
export const adminCategoryRoutes = Router();

adminCategoryRoutes.get(
  '/',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(listAdminCategoryList),
);

adminCategoryRoutes.post(
  '/',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateBody(createCategorySchema),
  asyncHandler(createCategory),
);

adminCategoryRoutes.patch(
  '/:categoryId',
  asyncHandler(authenticate),
  requireRole('admin'),
  validateBody(updateCategorySchema),
  asyncHandler(updateCategory),
);

adminCategoryRoutes.delete(
  '/:categoryId',
  asyncHandler(authenticate),
  requireRole('admin'),
  asyncHandler(deleteCategory),
);
