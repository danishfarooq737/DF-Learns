/**
 * Pure progress math (no database access) — unit-tested directly.
 * A course with zero lessons is 0% complete, never NaN.
 */
export function calculateProgressPercentage(
  completedLessons: number,
  totalLessons: number,
): number {
  if (totalLessons <= 0 || completedLessons <= 0) {
    return 0;
  }
  const boundedCompleted = Math.min(completedLessons, totalLessons);
  return Math.round((boundedCompleted / totalLessons) * 100);
}

/**
 * Derives the enrollment status from completion: every lesson completed
 * (and at least one lesson exists) means completed, otherwise active.
 * Withdrawn enrollments never reach this function — withdrawal is a
 * deliberate student action, not a progress state.
 */
export function deriveEnrollmentStatus(
  completedLessons: number,
  totalLessons: number,
): 'active' | 'completed' {
  if (totalLessons > 0 && completedLessons >= totalLessons) {
    return 'completed';
  }
  return 'active';
}
