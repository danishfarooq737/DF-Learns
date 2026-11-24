/**
 * Vitest setup: provides development-only dummy values for every required
 * environment variable so importing the app under test never fails env
 * validation. These values are NOT secrets and must never be used outside
 * the test process.
 */
process.env.NODE_ENV = 'test';
process.env.PORT = '5001';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/df-learn-test';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-that-is-long-enough';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-that-is-long-enough';
/**
 * AI tests run against the deterministic stub provider (no network, no
 * real key). The factory only builds the stub when NODE_ENV is "test",
 * so this can never leak into a real deployment.
 */
process.env.AI_PROVIDER = 'stub';
