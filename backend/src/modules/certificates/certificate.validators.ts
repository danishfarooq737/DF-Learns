import { z } from 'zod';

/**
 * Zod schemas for certificate endpoints. Validation runs in middleware
 * before any business logic, so services only ever receive valid data.
 */

const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

/** GET /api/v1/certificates/my — the caller's own certificates. */
export const certificateListQuerySchema = z.object({
  ...paginationQuery,
});

export type CertificateListQuery = z.infer<typeof certificateListQuerySchema>;

/**
 * Certificate ids are server-generated as `DFL-` + 8 characters from an
 * alphabet without lookalikes (no 0/O, no 1/I). Validating the path
 * parameter against that exact shape means a traversal sequence such as
 * `../` can never reach the certificate storage layer, and a malformed
 * id is a clean 400 instead of a database lookup.
 */
export const certificateIdParamSchema = z.object({
  certificateId: z
    .string()
    .regex(/^DFL-[A-HJ-NP-Z2-9]{8}$/, 'Invalid certificate id'),
});

export type CertificateIdParams = z.infer<typeof certificateIdParamSchema>;
