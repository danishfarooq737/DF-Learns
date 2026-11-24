import { expect, type APIRequestContext, type Page } from '@playwright/test';

/**
 * Shared E2E helpers (Sprint 9). UI helpers drive the real app in the
 * browser; API helpers talk to the real backend over HTTP (no mocks of
 * the app's own API anywhere in the suite).
 */
export const API_BASE = 'http://127.0.0.1:5001';

export const SEED_ADMIN = { email: 'admin@dflearn.dev', password: 'SeedPass123' };
export const SEED_INSTRUCTOR = { email: 'bilal@dflearn.dev', password: 'SeedPass123' };
export const STRONG_PASSWORD = 'E2ePass123';

/** Signs in through the UI and waits for the authenticated app shell. */
export async function signInViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/auth/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
}

/** Signs out through the header button and waits for the sign-in page. */
export async function signOutViaUi(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in/);
}

/** Registers a new student through the UI (shows the "Check your email" state). */
export async function registerStudentViaUi(page: Page, email: string): Promise<void> {
  await page.goto('/auth/sign-up');
  await page.getByLabel('Full name').fill('E2E Student');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(STRONG_PASSWORD);
  await page.getByLabel('Confirm password').fill(STRONG_PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
}

/** Logs in over the API and returns the bearer access token. */
export async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const response = await request.post(`${API_BASE}/api/v1/auth/login`, {
    data: { email, password },
  });
  expect(response.ok(), `login failed for ${email}: ${response.status()}`).toBeTruthy();
  const body = (await response.json()) as { data: { accessToken: string } };
  return body.data.accessToken;
}

/** Registers a user over the API (always creates a student). */
export async function apiRegister(
  request: APIRequestContext,
  name: string,
  email: string,
): Promise<void> {
  const response = await request.post(`${API_BASE}/api/v1/auth/register`, {
    data: {
      name,
      email,
      password: STRONG_PASSWORD,
      confirmPassword: STRONG_PASSWORD,
    },
  });
  expect(response.status(), `register failed for ${email}: ${response.status()}`).toBe(201);
}

export function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}
