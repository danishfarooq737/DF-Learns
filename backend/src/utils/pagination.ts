/** Parsed, bounded pagination parameters shared by every list endpoint. */
export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
}

/** Maximum page size any client may request — unbounded responses are never served. */
export const MAX_PAGE_LIMIT = 50;

/** Default page size when the client does not ask for one. */
export const DEFAULT_PAGE_LIMIT = 12;

/** Builds bounded pagination parameters from already-validated query input. */
export function buildPaginationParams(page: number, limit: number): PaginationParams {
  const safeLimit = Math.min(Math.max(limit, 1), MAX_PAGE_LIMIT);
  const safePage = Math.max(page, 1);
  return { page: safePage, limit: safeLimit, skip: (safePage - 1) * safeLimit };
}

/** The pagination block every list response carries. */
export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

/** Builds the pagination block from a total count and the request parameters. */
export function buildPaginationMeta(
  totalItems: number,
  params: PaginationParams,
): PaginationMeta {
  const totalPages = Math.max(Math.ceil(totalItems / params.limit), 1);
  return {
    page: params.page,
    limit: params.limit,
    totalItems,
    totalPages,
    hasNextPage: params.page < totalPages,
    hasPreviousPage: params.page > 1,
  };
}
