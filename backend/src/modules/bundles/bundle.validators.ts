import { z } from 'zod';
import { isObjectId } from '../../utils/ids';

/**
 * Zod schemas for bundle endpoints. Validation runs in middleware
 * before any business logic, so services only ever receive valid data.
 */

const objectIdSchema = z
  .string()
  .refine((value) => isObjectId(value), 'Must be a valid id');

const bundleFields = {
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(150),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters')
    .max(5000),
  courses: z
    .array(objectIdSchema)
    .min(2, 'A bundle must contain at least two courses')
    .max(50),
  price: z.number().min(0, 'Price cannot be negative').max(100000).default(0),
};

export const createBundleSchema = z.object(bundleFields).strict();

export const updateBundleSchema = z
  .object({
    name: bundleFields.name.optional(),
    description: bundleFields.description.optional(),
    courses: bundleFields.courses.optional(),
    price: bundleFields.price.optional(),
  })
  .strict()
  .refine((values) => Object.keys(values).length > 0, 'Provide at least one field to update');

export const bundleListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const bundleIdParamSchema = z.object({
  bundleId: objectIdSchema,
});

export type CreateBundleInput = z.infer<typeof createBundleSchema>;
export type UpdateBundleInput = z.infer<typeof updateBundleSchema>;
export type BundleListQuery = z.infer<typeof bundleListQuerySchema>;
export type BundleIdParams = z.infer<typeof bundleIdParamSchema>;
