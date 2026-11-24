import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import { QuestionModel, type QuestionDocument } from '../modules/quizzes/question.model';
import {
  computePercentage,
  isShortAnswerCorrect,
  mapDisplayIndexToOriginal,
  mapOriginalIndexToDisplay,
  normalizeShortAnswer,
  scoreQuestionAnswer,
  shuffledCopy,
} from '../modules/quizzes/scoring';

/**
 * Scoring unit tests — pure functions, no database. Question documents
 * are built with the model constructor (never saved), so the shapes are
 * exactly what the service hands to the scorer.
 */

function buildQuestion(overrides: Record<string, unknown>): QuestionDocument {
  return new QuestionModel({
    quiz: new mongoose.Types.ObjectId(),
    type: 'multiple_choice',
    questionText: 'What is 2 + 2?',
    options: [{ text: '3' }, { text: '4' }, { text: '5' }],
    correctOptionIndex: 1,
    points: 2,
    order: 0,
    ...overrides,
  });
}

describe('normalizeShortAnswer', () => {
  it('trims, lowercases and collapses inner whitespace', () => {
    expect(normalizeShortAnswer('  TypeScript   IS   Great ')).toBe('typescript is great');
  });

  it('leaves an already-normal answer unchanged', () => {
    expect(normalizeShortAnswer('paris')).toBe('paris');
  });
});

describe('isShortAnswerCorrect', () => {
  it('matches exactly after normalizing case and whitespace', () => {
    expect(isShortAnswerCorrect('  PARIS ', 'Paris', undefined)).toBe(true);
    expect(isShortAnswerCorrect('new   york', 'New York', undefined)).toBe(true);
  });

  it('rejects a different answer', () => {
    expect(isShortAnswerCorrect('London', 'Paris', undefined)).toBe(false);
  });

  it('rejects an empty answer even when keywords are configured', () => {
    expect(isShortAnswerCorrect('   ', 'Paris', ['paris'])).toBe(false);
  });

  it('passes when every keyword appears, even without an exact match', () => {
    expect(isShortAnswerCorrect('a closure captures its scope', undefined, ['closure', 'scope'])).toBe(true);
    expect(isShortAnswerCorrect('a closure captures variables', undefined, ['closure', 'scope'])).toBe(false);
  });

  it('passes on an exact match when keywords are also configured', () => {
    expect(isShortAnswerCorrect('Paris', 'Paris', ['france'])).toBe(true);
  });

  it('fails when there is no accepted answer and no keywords', () => {
    expect(isShortAnswerCorrect('anything', undefined, undefined)).toBe(false);
  });
});

describe('scoreQuestionAnswer', () => {
  it('scores a correct multiple-choice answer with full points', () => {
    const question = buildQuestion({});
    expect(scoreQuestionAnswer(question, 1)).toEqual({ isCorrect: true, pointsEarned: 2 });
  });

  it('scores a wrong multiple-choice answer with zero points', () => {
    const question = buildQuestion({});
    expect(scoreQuestionAnswer(question, 0)).toEqual({ isCorrect: false, pointsEarned: 0 });
  });

  it('scores a mistyped answer as wrong, never as an error', () => {
    const question = buildQuestion({});
    expect(scoreQuestionAnswer(question, '4')).toEqual({ isCorrect: false, pointsEarned: 0 });
    expect(scoreQuestionAnswer(question, undefined)).toEqual({ isCorrect: false, pointsEarned: 0 });
  });

  it('requires the exact option set for multiple select (no partial credit)', () => {
    const question = buildQuestion({
      type: 'multiple_select',
      options: [{ text: 'A' }, { text: 'B' }, { text: 'C' }, { text: 'D' }],
      correctOptionIndex: undefined,
      correctOptionIndexes: [0, 2],
      points: 3,
    });
    expect(scoreQuestionAnswer(question, [2, 0])).toEqual({ isCorrect: true, pointsEarned: 3 });
    expect(scoreQuestionAnswer(question, [0])).toEqual({ isCorrect: false, pointsEarned: 0 });
    expect(scoreQuestionAnswer(question, [0, 1, 2])).toEqual({ isCorrect: false, pointsEarned: 0 });
    expect(scoreQuestionAnswer(question, [0, 0, 2])).toEqual({ isCorrect: true, pointsEarned: 3 });
  });

  it('scores true/false answers', () => {
    const question = buildQuestion({
      type: 'true_false',
      options: [{ text: 'True' }, { text: 'False' }],
      correctOptionIndex: undefined,
      correctBoolean: true,
      points: 1,
    });
    expect(scoreQuestionAnswer(question, true)).toEqual({ isCorrect: true, pointsEarned: 1 });
    expect(scoreQuestionAnswer(question, false)).toEqual({ isCorrect: false, pointsEarned: 0 });
  });

  it('scores short answers case-insensitively', () => {
    const question = buildQuestion({
      type: 'short_answer',
      options: [],
      correctOptionIndex: undefined,
      correctAnswerText: 'Paris',
      points: 4,
    });
    expect(scoreQuestionAnswer(question, '  paris ')).toEqual({ isCorrect: true, pointsEarned: 4 });
    expect(scoreQuestionAnswer(question, 'London')).toEqual({ isCorrect: false, pointsEarned: 0 });
  });
});

describe('computePercentage', () => {
  it('returns 0 when there are no points', () => {
    expect(computePercentage(5, 0)).toBe(0);
  });

  it('rounds to the nearest whole percent', () => {
    expect(computePercentage(1, 3)).toBe(33);
    expect(computePercentage(2, 3)).toBe(67);
    expect(computePercentage(7, 10)).toBe(70);
  });
});

describe('display-space mapping', () => {
  it('maps display indexes to original indexes and back', () => {
    const optionOrder = [2, 0, 1];
    expect(mapDisplayIndexToOriginal(optionOrder, 0)).toBe(2);
    expect(mapDisplayIndexToOriginal(optionOrder, 1)).toBe(0);
    expect(mapDisplayIndexToOriginal(optionOrder, 2)).toBe(1);
    expect(mapDisplayIndexToOriginal(optionOrder, 3)).toBe(-1);
    expect(mapOriginalIndexToDisplay(optionOrder, 2)).toBe(0);
    expect(mapOriginalIndexToDisplay(optionOrder, 0)).toBe(1);
  });
});

describe('shuffledCopy', () => {
  it('returns a new array with the same elements', () => {
    const original = [1, 2, 3, 4, 5];
    const shuffled = shuffledCopy(original);
    expect(shuffled).toHaveLength(5);
    expect([...shuffled].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(shuffled).not.toBe(original);
    expect(original).toEqual([1, 2, 3, 4, 5]);
  });
});
