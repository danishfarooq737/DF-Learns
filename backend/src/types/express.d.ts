import type { AuthenticatedUser } from '../middleware/authenticate';

declare global {
  // Extends the Express request object with the authenticated user set by
  // the authenticate middleware. Undefined when the request is anonymous.
  // `validatedQuery` carries the Zod-validated query string (see
  // middleware/validate.ts) — handlers read it instead of the raw query.
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      validatedQuery?: unknown;
      validatedParams?: unknown;
    }
  }
}

export {};
