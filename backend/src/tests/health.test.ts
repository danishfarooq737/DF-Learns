import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';

const app = createApp();

describe('GET /api/v1/health', () => {
  it('returns 200 with the canonical success shape and status ok', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.service).toBe('df-learn-api');
    expect(typeof response.body.data.uptimeSeconds).toBe('number');
    expect(response.body.message).toBe('Service is healthy');
  });

  it('echoes a request id in the response header', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.headers['x-request-id']).toBeDefined();
    expect(typeof response.headers['x-request-id']).toBe('string');
  });

  it('reuses a client-supplied request id', async () => {
    const response = await request(app)
      .get('/api/v1/health')
      .set('x-request-id', 'test-request-id-123');

    expect(response.headers['x-request-id']).toBe('test-request-id-123');
  });
});

describe('GET /api/v1/health/ready', () => {
  it('returns 503 with SERVICE_UNAVAILABLE while the database is not connected', async () => {
    const response = await request(app).get('/api/v1/health/ready');

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(response.body.error.details.checks.database).toBe('disconnected');
  });
});

describe('unknown routes', () => {
  it('returns 404 with the canonical NOT_FOUND error shape', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
