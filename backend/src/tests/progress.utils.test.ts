import { describe, expect, it } from 'vitest';
import {
  calculateProgressPercentage,
  deriveEnrollmentStatus,
} from '../modules/progress/progress.utils';

describe('calculateProgressPercentage', () => {
  it('returns 0 when the course has no lessons (never NaN)', () => {
    expect(calculateProgressPercentage(0, 0)).toBe(0);
  });

  it('returns 0 when nothing is completed', () => {
    expect(calculateProgressPercentage(0, 4)).toBe(0);
  });

  it('returns 50 for one of two lessons and 100 when all are done', () => {
    expect(calculateProgressPercentage(1, 2)).toBe(50);
    expect(calculateProgressPercentage(4, 4)).toBe(100);
  });

  it('rounds to the nearest whole percent and caps at 100', () => {
    expect(calculateProgressPercentage(1, 3)).toBe(33);
    expect(calculateProgressPercentage(2, 3)).toBe(67);
    expect(calculateProgressPercentage(5, 4)).toBe(100);
  });
});

describe('deriveEnrollmentStatus', () => {
  it('is completed only when every lesson is done and at least one exists', () => {
    expect(deriveEnrollmentStatus(3, 3)).toBe('completed');
    expect(deriveEnrollmentStatus(2, 3)).toBe('active');
    expect(deriveEnrollmentStatus(0, 0)).toBe('active');
  });
});
