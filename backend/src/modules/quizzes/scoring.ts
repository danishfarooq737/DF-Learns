import type { QuestionDocument } from './question.model';
import type { AnswerValue } from './quizAttempt.model';

/**
 * Server-side scoring (brief §6E). Pure functions — no database access,
 * so they are unit-tested directly. The client never computes a score:
 * every point is earned here, from the stored correct answers.
 *
 * Short-answer rule (documented in the Question model and the API docs):
 * the answer passes when it exactly matches the accepted answer after
 * normalizing (trim, lowercase, collapse inner whitespace), OR when
 * `acceptedKeywords` is configured and EVERY keyword appears in the
 * normalized answer (case-insensitive substring). All-or-nothing: a
 * question earns its full points or none.
 */

const WHITESPACE_RUN = /\s+/g;

/** Normalizes a short answer for comparison: trim, lowercase, collapse whitespace. */
export function normalizeShortAnswer(value: string): string {
  return value.trim().toLowerCase().replace(WHITESPACE_RUN, ' ');
}

/** True when the normalized answer contains every keyword (case-insensitive). */
function matchesAllKeywords(normalizedAnswer: string, keywords: string[]): boolean {
  if (keywords.length === 0) {
    return false;
  }
  return keywords.every((keyword) => {
    const normalizedKeyword = normalizeShortAnswer(keyword);
    return normalizedKeyword !== '' && normalizedAnswer.includes(normalizedKeyword);
  });
}

/**
 * True when a short answer passes: an exact normalized match against the
 * accepted answer text, or a full keyword match when keywords are set.
 */
export function isShortAnswerCorrect(
  answer: string,
  correctAnswerText: string | undefined,
  acceptedKeywords: string[] | undefined,
): boolean {
  const normalizedAnswer = normalizeShortAnswer(answer);
  if (normalizedAnswer === '') {
    return false;
  }
  if (correctAnswerText !== undefined && normalizedAnswer === normalizeShortAnswer(correctAnswerText)) {
    return true;
  }
  return matchesAllKeywords(normalizedAnswer, acceptedKeywords ?? []);
}

/** True when two index arrays hold the same set (order-independent, duplicates ignored). */
function sameIndexSet(first: number[], second: number[]): boolean {
  if (first.length !== second.length) {
    return false;
  }
  const secondSet = new Set(second);
  return first.every((index) => secondSet.has(index));
}

/**
 * Scores one answer against a question. `selectedAnswer` must already be
 * in ORIGINAL option space (the service maps display indexes back through
 * the attempt's snapshot before calling this). An absent or mistyped
 * answer scores 0 — never an error, so one bad answer cannot fail a
 * whole submission.
 */
export function scoreQuestionAnswer(
  question: QuestionDocument,
  selectedAnswer: AnswerValue | undefined,
): { isCorrect: boolean; pointsEarned: number } {
  const noPoints = { isCorrect: false, pointsEarned: 0 };
  if (selectedAnswer === undefined) {
    return noPoints;
  }
  if (question.type === 'multiple_choice') {
    if (typeof selectedAnswer !== 'number') {
      return noPoints;
    }
    const correct = selectedAnswer === question.correctOptionIndex;
    return { isCorrect: correct, pointsEarned: correct ? question.points : 0 };
  }
  if (question.type === 'multiple_select') {
    if (!Array.isArray(selectedAnswer)) {
      return noPoints;
    }
    const uniqueSelected = [...new Set(selectedAnswer)];
    if (uniqueSelected.some((index) => typeof index !== 'number')) {
      return noPoints;
    }
    const correct = sameIndexSet(
      uniqueSelected as number[],
      question.correctOptionIndexes ?? [],
    );
    return { isCorrect: correct, pointsEarned: correct ? question.points : 0 };
  }
  if (question.type === 'true_false') {
    if (typeof selectedAnswer !== 'boolean') {
      return noPoints;
    }
    const correct = selectedAnswer === question.correctBoolean;
    return { isCorrect: correct, pointsEarned: correct ? question.points : 0 };
  }
  if (typeof selectedAnswer !== 'string') {
    return noPoints;
  }
  const correct = isShortAnswerCorrect(
    selectedAnswer,
    question.correctAnswerText,
    question.acceptedKeywords,
  );
  return { isCorrect: correct, pointsEarned: correct ? question.points : 0 };
}

/** Rounded percentage (score / totalPoints * 100); 0 when there are no points. */
export function computePercentage(score: number, totalPoints: number): number {
  if (totalPoints <= 0) {
    return 0;
  }
  return Math.round((score / totalPoints) * 100);
}

/**
 * Maps a displayed option index back to the original option index using
 * the attempt's snapshot (`order[displayIndex] = originalIndex`).
 * Returns -1 when the display index is out of range (treated as wrong).
 */
export function mapDisplayIndexToOriginal(optionOrder: number[], displayIndex: number): number {
  if (!Number.isInteger(displayIndex) || displayIndex < 0 || displayIndex >= optionOrder.length) {
    return -1;
  }
  const originalIndex = optionOrder[displayIndex];
  return originalIndex === undefined ? -1 : originalIndex;
}

/** Maps an original option index to the display index the student saw. */
export function mapOriginalIndexToDisplay(optionOrder: number[], originalIndex: number): number {
  const displayIndex = optionOrder.indexOf(originalIndex);
  return displayIndex === -1 ? originalIndex : displayIndex;
}

/** Returns a shuffled copy (Fisher–Yates). The attempt snapshot stores the result. */
export function shuffledCopy<T>(items: readonly T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const current = shuffled[index] as T;
    const swap = shuffled[swapIndex] as T;
    shuffled[index] = swap;
    shuffled[swapIndex] = current;
  }
  return shuffled;
}
