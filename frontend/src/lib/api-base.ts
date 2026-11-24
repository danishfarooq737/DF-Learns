/**
 * Base URL of the DF Learn API. In development the Vite dev server proxies
 * /api to the backend, so the '/api/v1' fallback works without any env var.
 * In production, set VITE_API_URL to the deployed backend origin.
 */
export const API_BASE_URL: string = import.meta.env.VITE_API_URL ?? '/api/v1';
