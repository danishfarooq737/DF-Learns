import { generateUniqueSlug, slugifyTitle } from '../../utils/slug';
import { assertObjectId } from '../../utils/ids';
import { conflictError, notFoundError } from '../../utils/appError';
import {
  countCoursesForCategory,
  createCategory as createCategoryRecord,
  deleteCategoryById,
  findCategoryById,
  findCategoryByName,
  findCategoryBySlug,
  listCategories,
  saveCategory,
} from './category.repository';
import { toCategoryView, type CategoryView } from './category.model';
import type { CreateCategoryInput, UpdateCategoryInput } from './category.validators';

/** POST /admin/categories — creates a category (admin only). */
export async function createCategory(input: CreateCategoryInput): Promise<CategoryView> {
  const nameConflict = await findCategoryByName(input.name);
  if (nameConflict !== null) {
    throw conflictError('A category with this name already exists');
  }
  const uniqueSlug = await generateUniqueSlug(slugifyTitle(input.name), async (candidate) => {
    const existingCategory = await findCategoryBySlug(candidate);
    return existingCategory !== null;
  });
  const category = await createCategoryRecord({
    name: input.name,
    slug: uniqueSlug,
    description: input.description,
  });
  return toCategoryView(category);
}

/** GET /categories — the public category list (for catalog filters). */
export async function listPublicCategories(): Promise<CategoryView[]> {
  const categories = await listCategories();
  return categories.map((category) => toCategoryView(category));
}

/** GET /admin/categories — the full category list for admins. */
export async function listAdminCategories(): Promise<CategoryView[]> {
  return listPublicCategories();
}

/** PATCH /admin/categories/:categoryId — renames a category (slug follows the name). */
export async function updateCategory(
  categoryId: string,
  input: UpdateCategoryInput,
): Promise<CategoryView> {
  const category = await findCategoryById(assertObjectId(categoryId, 'Category'));
  if (category === null) {
    throw notFoundError('Category');
  }
  if (input.name !== undefined && input.name !== category.name) {
    const nameConflict = await findCategoryByName(input.name);
    if (nameConflict !== null && nameConflict.id !== category.id) {
      throw conflictError('A category with this name already exists');
    }
    category.name = input.name;
    category.slug = await generateUniqueSlug(slugifyTitle(input.name), async (candidate) => {
      const existingCategory = await findCategoryBySlug(candidate);
      return existingCategory !== null && existingCategory.id !== category.id;
    });
  }
  if (input.description !== undefined) {
    category.description = input.description;
  }
  await saveCategory(category);
  return toCategoryView(category);
}

/**
 * DELETE /admin/categories/:categoryId — refused with 409 while any
 * course references the category (deleting a used category would orphan
 * courses).
 */
export async function deleteCategory(categoryId: string): Promise<{ deleted: boolean }> {
  const category = await findCategoryById(assertObjectId(categoryId, 'Category'));
  if (category === null) {
    throw notFoundError('Category');
  }
  const referencingCourses = await countCoursesForCategory(category.id as string);
  if (referencingCourses > 0) {
    throw conflictError(
      'This category cannot be deleted because courses use it. Move the courses first.',
    );
  }
  await deleteCategoryById(category.id as string);
  return { deleted: true };
}
