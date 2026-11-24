import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { QuizzesPage } from '@/pages/QuizzesPage';
import { questionFormSchema, quizFormSchema } from '@/schemas/quiz';
import type { AttemptListResponse } from '@/types/api';

const sampleAttempts: AttemptListResponse = {
  attempts: [
    {
      id: 'attempt-1',
      quizId: 'quiz-1',
      quizTitle: 'React Basics Quiz',
      courseId: 'course-1',
      courseTitle: 'React Basics',
      status: 'submitted',
      score: 4,
      totalPoints: 5,
      percentage: 80,
      passed: true,
      startedAt: '2026-11-23T10:00:00.000Z',
      submittedAt: '2026-11-23T10:05:00.000Z',
      timeSpentSeconds: 300,
    },
    {
      id: 'attempt-2',
      quizId: 'quiz-2',
      quizTitle: 'Node Quiz',
      courseId: 'course-1',
      courseTitle: 'React Basics',
      status: 'in_progress',
      score: 0,
      totalPoints: 3,
      percentage: 0,
      passed: false,
      startedAt: '2026-11-23T11:00:00.000Z',
    },
  ],
  pagination: {
    page: 1,
    limit: 20,
    totalItems: 2,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

vi.mock('@/services/quiz.service', () => ({
  listMyAttempts: vi.fn(async (): Promise<AttemptListResponse> => sampleAttempts),
}));

function renderWithProviders(node: React.ReactNode): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('quizFormSchema', () => {
  it('accepts a complete quiz and an untimed, unlimited one', () => {
    const timed = quizFormSchema.safeParse({
      title: 'React Basics Quiz',
      description: 'Covers hooks and state.',
      timeLimitMinutes: 30,
      passingScorePercent: 70,
      maxAttempts: 3,
      shuffleQuestions: true,
      shuffleAnswers: false,
    });
    expect(timed.success).toBe(true);

    const untimed = quizFormSchema.safeParse({
      title: 'React Basics Quiz',
      timeLimitMinutes: null,
      passingScorePercent: 70,
      maxAttempts: null,
      shuffleQuestions: false,
      shuffleAnswers: false,
    });
    expect(untimed.success).toBe(true);
  });

  it('rejects a title under 3 characters and a passing score over 100', () => {
    const shortTitle = quizFormSchema.safeParse({
      title: 'Q',
      passingScorePercent: 70,
      shuffleQuestions: false,
      shuffleAnswers: false,
    });
    expect(shortTitle.success).toBe(false);

    const badPassing = quizFormSchema.safeParse({
      title: 'React Basics Quiz',
      passingScorePercent: 101,
      shuffleQuestions: false,
      shuffleAnswers: false,
    });
    expect(badPassing.success).toBe(false);
  });

  it('rejects maxAttempts of 0', () => {
    const result = quizFormSchema.safeParse({
      title: 'React Basics Quiz',
      passingScorePercent: 70,
      maxAttempts: 0,
      shuffleQuestions: false,
      shuffleAnswers: false,
    });
    expect(result.success).toBe(false);
  });
});

describe('questionFormSchema', () => {
  it('accepts a valid multiple-choice question', () => {
    const result = questionFormSchema.safeParse({
      type: 'multiple_choice',
      questionText: 'What does useState return?',
      options: [{ text: 'A pair' }, { text: 'A string' }],
      correctOptionIndex: 0,
      points: 2,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a multiple-choice question whose correct index is out of range', () => {
    const result = questionFormSchema.safeParse({
      type: 'multiple_choice',
      questionText: 'What does useState return?',
      options: [{ text: 'A pair' }, { text: 'A string' }],
      correctOptionIndex: 5,
      points: 1,
    });
    expect(result.success).toBe(false);
  });

  it('rejects duplicate correct indexes on a multiple-select question', () => {
    const result = questionFormSchema.safeParse({
      type: 'multiple_select',
      questionText: 'Which are hooks?',
      options: [{ text: 'useState' }, { text: 'useEffect' }],
      correctOptionIndexes: [0, 0],
      points: 1,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a short answer with neither an accepted answer nor keywords', () => {
    const result = questionFormSchema.safeParse({
      type: 'short_answer',
      questionText: 'Name one React hook.',
      points: 1,
    });
    expect(result.success).toBe(false);
  });

  it('accepts a short answer scored by keywords only, and a true/false question', () => {
    const keywordAnswer = questionFormSchema.safeParse({
      type: 'short_answer',
      questionText: 'Name one React hook.',
      acceptedKeywords: ['useState'],
      points: 1,
    });
    expect(keywordAnswer.success).toBe(true);

    const trueFalse = questionFormSchema.safeParse({
      type: 'true_false',
      questionText: 'React is a framework.',
      correctBoolean: false,
      points: 1,
    });
    expect(trueFalse.success).toBe(true);
  });
});

describe('QuizzesPage', () => {
  it('lists the student’s attempts with scores and review links', async () => {
    renderWithProviders(<QuizzesPage />);

    await waitFor(() => {
      expect(screen.getByText('React Basics Quiz')).toBeInTheDocument();
    });
    expect(screen.getByText('80% · Passed')).toBeInTheDocument();
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.getByText('Review')).toBeInTheDocument();
    expect(screen.getByText('Continue')).toBeInTheDocument();
  });
});
