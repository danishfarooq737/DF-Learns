import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest runs without globals here, so Testing Library's automatic
// cleanup is not registered — unmount after every test explicitly to
// keep renders isolated between tests in the same file.
afterEach(() => {
  cleanup();
});
