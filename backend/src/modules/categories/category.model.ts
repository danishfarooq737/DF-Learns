import mongoose, { type HydratedDocument, Schema } from 'mongoose';

export interface CategoryAttributes {
  name: string;
  slug: string;
  description?: string | undefined;
}

export interface CategoryDocument extends CategoryAttributes, mongoose.Document {
  createdAt: Date;
  updatedAt: Date;
}

export type CategoryModel = mongoose.Model<CategoryDocument>;

/** The public shape of a category. */
export interface CategoryView {
  id: string;
  name: string;
  slug: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

/** Converts a category document into its public shape. */
export function toCategoryView(category: CategoryDocument): CategoryView {
  const view: CategoryView = {
    id: category.id as string,
    name: category.name,
    slug: category.slug,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
  if (category.description !== undefined) {
    view.description = category.description;
  }
  return view;
}

const categorySchema = new Schema<CategoryDocument, CategoryModel>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, required: false, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

categorySchema.index({ name: 1 }, { unique: true });

export type CategoryHydratedDocument = HydratedDocument<CategoryDocument>;

export const CategoryModel: CategoryModel =
  (mongoose.models.Category as CategoryModel | undefined) ??
  mongoose.model<CategoryDocument, CategoryModel>('Category', categorySchema);
