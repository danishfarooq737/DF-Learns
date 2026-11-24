import { CourseModel } from '../courses/course.model';
import { CategoryModel, type CategoryDocument } from './category.model';

export async function findCategoryById(categoryId: string): Promise<CategoryDocument | null> {
  return CategoryModel.findById(categoryId).exec();
}

export async function findCategoryBySlug(slug: string): Promise<CategoryDocument | null> {
  return CategoryModel.findOne({ slug }).exec();
}

/** Case-insensitive name lookup (collation strength 2 ignores case). */
export async function findCategoryByName(name: string): Promise<CategoryDocument | null> {
  return CategoryModel.findOne({ name })
    .collation({ locale: 'en', strength: 2 })
    .exec();
}

export async function listCategories(): Promise<CategoryDocument[]> {
  return CategoryModel.find({}).sort({ name: 1 }).exec();
}

export async function createCategory(attributes: {
  name: string;
  slug: string;
  description?: string | undefined;
}): Promise<CategoryDocument> {
  const category = new CategoryModel(attributes);
  await category.save();
  return category;
}

/** Persists changes made to a loaded category document. */
export async function saveCategory(category: CategoryDocument): Promise<CategoryDocument> {
  await category.save();
  return category;
}

export async function deleteCategoryById(categoryId: string): Promise<void> {
  await CategoryModel.deleteOne({ _id: categoryId }).exec();
}

/** How many courses reference this category (delete safeguard). */
export async function countCoursesForCategory(categoryId: string): Promise<number> {
  return CourseModel.countDocuments({ category: categoryId }).exec();
}
