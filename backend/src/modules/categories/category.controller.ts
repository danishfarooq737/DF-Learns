import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/apiResponse';
import {
  createCategory as createCategoryService,
  deleteCategory as deleteCategoryService,
  listAdminCategories,
  listPublicCategories,
  updateCategory as updateCategoryService,
} from './category.service';
import type { CreateCategoryInput, UpdateCategoryInput } from './category.validators';

/** GET /api/v1/categories — the public category list. */
export async function listCategories(_request: Request, response: Response): Promise<void> {
  const categories = await listPublicCategories();
  sendSuccess(response, 200, { categories }, 'Categories retrieved');
}

/** POST /api/v1/admin/categories — creates a category (admin only). */
export async function createCategory(request: Request, response: Response): Promise<void> {
  const input = request.body as CreateCategoryInput;
  const category = await createCategoryService(input);
  sendSuccess(response, 201, { category }, 'Category created');
}

/** GET /api/v1/admin/categories — the full category list (admin only). */
export async function listAdminCategoryList(
  _request: Request,
  response: Response,
): Promise<void> {
  const categories = await listAdminCategories();
  sendSuccess(response, 200, { categories }, 'Categories retrieved');
}

/** PATCH /api/v1/admin/categories/:categoryId — renames a category. */
export async function updateCategory(request: Request, response: Response): Promise<void> {
  const categoryId = request.params.categoryId as string;
  const input = request.body as UpdateCategoryInput;
  const category = await updateCategoryService(categoryId, input);
  sendSuccess(response, 200, { category }, 'Category updated');
}

/** DELETE /api/v1/admin/categories/:categoryId — removes an unused category. */
export async function deleteCategory(request: Request, response: Response): Promise<void> {
  const categoryId = request.params.categoryId as string;
  const result = await deleteCategoryService(categoryId);
  sendSuccess(response, 200, result, 'Category deleted');
}
