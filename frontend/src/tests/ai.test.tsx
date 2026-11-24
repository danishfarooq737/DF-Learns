import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { AssistantChatPage } from '@/pages/AssistantChatPage';
import {
  chatWithAssistant,
  generateLessonSummary,
  generateQuizWithAi,
  getLessonSummary,
} from '@/services/ai.service';
import type {
  AssistantChatResponse,
  EnrollmentListResponse,
  GenerateQuizResponse,
  LessonSummary,
  Quiz,
  QuizQuestion,
} from '@/types/api';

/**
 * Frontend AI tests: the service layer is verified against a mocked
 * api-client (URLs + payloads), and the assistant chat page is verified
 * as a component with mocked services — no network is involved.
 */

vi.mock('@/lib/api-client', () => ({
  apiRequest: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  },
}));

/** Fresh mock call history for every test (the apiRequest mock is shared file-wide). */
beforeEach(() => {
  vi.clearAllMocks();
});

const sampleQuiz: Quiz = {
  id: 'quiz-1',
  courseId: 'course-1',
  lessonId: 'lesson-1',
  title: 'Variables Quiz',
  description: 'Generated from the Variables lesson.',
  timeLimitMinutes: null,
  passingScorePercent: 70,
  maxAttempts: null,
  shuffleQuestions: false,
  shuffleAnswers: false,
  status: 'draft',
  aiGenerated: true,
  aiGeneratedAt: '2026-11-23T12:00:00.000Z',
  questionCount: 2,
  createdAt: '2026-11-23T12:00:00.000Z',
  updatedAt: '2026-11-23T12:00:00.000Z',
};

const sampleQuestions: QuizQuestion[] = [
  {
    id: 'question-1',
    quizId: 'quiz-1',
    type: 'multiple_choice',
    questionText: 'What does a constant store?',
    options: [{ text: 'A value' }, { text: 'Nothing' }],
    correctOptionIndex: 0,
    points: 1,
    order: 0,
    createdAt: '2026-11-23T12:00:00.000Z',
    updatedAt: '2026-11-23T12:00:00.000Z',
  },
  {
    id: 'question-2',
    quizId: 'quiz-1',
    type: 'short_answer',
    questionText: 'What is the capital of France?',
    options: [],
    correctAnswerText: 'Paris',
    points: 1,
    order: 1,
    createdAt: '2026-11-23T12:00:00.000Z',
    updatedAt: '2026-11-23T12:00:00.000Z',
  },
];

const sampleSummary: LessonSummary = {
  lessonId: 'lesson-1',
  courseId: 'course-1',
  summary: 'Variables store values. Constants cannot be reassigned.',
  generatedAt: '2026-11-23T12:00:00.000Z',
  source: 'lesson-text',
  provider: 'stub',
  providerModel: 'stub-1.0',
};

describe('ai.service', () => {
  it('calls the generate-quiz endpoint with the lesson, count and difficulty', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    const mockedRequest = vi.mocked(apiRequest);
    const expected: GenerateQuizResponse = { quiz: sampleQuiz, questions: sampleQuestions };
    mockedRequest.mockResolvedValueOnce(expected);

    const result = await generateQuizWithAi('course-1', {
      lessonId: 'lesson-1',
      questionCount: 3,
      difficulty: 'beginner',
    });
    expect(result).toEqual(expected);
    expect(mockedRequest).toHaveBeenCalledWith('/courses/course-1/ai/generate-quiz', {
      method: 'POST',
      body: JSON.stringify({
        lessonId: 'lesson-1',
        questionCount: 3,
        difficulty: 'beginner',
      }),
    });
  });

  it('fetches the cached summary without a body and generates with a POST', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    const mockedRequest = vi.mocked(apiRequest);
    mockedRequest
      .mockResolvedValueOnce({ summary: sampleSummary })
      .mockResolvedValueOnce({ summary: sampleSummary });

    const cached = await getLessonSummary('course-1', 'lesson-1');
    expect(cached.summary).toEqual(sampleSummary);
    expect(mockedRequest.mock.calls[0]).toEqual([
      '/courses/course-1/lessons/lesson-1/ai/summary',
    ]);

    const generated = await generateLessonSummary('course-1', 'lesson-1');
    expect(generated.summary).toEqual(sampleSummary);
    expect(mockedRequest.mock.calls[1]).toEqual([
      '/courses/course-1/lessons/lesson-1/ai/summary',
      { method: 'POST', body: JSON.stringify({}) },
    ]);
  });

  it('sends the assistant question (and course when selected) to the chat endpoint', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    const mockedRequest = vi.mocked(apiRequest);
    const chat: AssistantChatResponse = {
      answer: 'Variables store values.',
      sources: [
        {
          courseId: 'course-1',
          courseTitle: 'React Basics',
          lessonId: 'lesson-1',
          lessonTitle: 'Variables',
        },
      ],
      grounded: true,
      provider: 'stub',
      model: 'stub-1.0',
    };
    mockedRequest.mockResolvedValueOnce({ chat });

    const result = await chatWithAssistant('What are variables?', 'course-1');
    expect(result.chat).toEqual(chat);
    expect(mockedRequest).toHaveBeenCalledWith('/ai/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ question: 'What are variables?', courseId: 'course-1' }),
    });
  });
});

vi.mock('@/services/enrollment.service', () => ({
  listMyEnrollments: vi.fn(
    async (): Promise<EnrollmentListResponse> => ({
      enrollments: [
        {
          id: 'enrollment-1',
          student: { id: 'student-1', name: 'Danish Farooq', email: 'danish@example.com' },
          course: {
            id: 'course-1',
            title: 'React Basics',
            slug: 'react-basics',
            price: 0,
            isFree: true,
            status: 'published',
          },
          status: 'active',
          enrolledAt: '2026-11-23T10:00:00.000Z',
          progressPercentage: 50,
          completedLessons: 1,
          totalLessons: 2,
          nextLesson: { id: 'lesson-2', title: 'Setup' },
          createdAt: '2026-11-23T10:00:00.000Z',
          updatedAt: '2026-11-23T10:00:00.000Z',
        },
      ],
      pagination: {
        page: 1,
        limit: 50,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    }),
  ),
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

describe('AssistantChatPage', () => {
  it('shows the course selector, sends a question and displays the answer with sources', async () => {
    const { apiRequest } = await import('@/lib/api-client');
    vi.mocked(apiRequest).mockResolvedValueOnce({
      chat: {
        answer: 'Variables store values, and constants cannot be reassigned.',
        sources: [
          {
            courseId: 'course-1',
            courseTitle: 'React Basics',
            lessonId: 'lesson-1',
            lessonTitle: 'Variables',
          },
        ],
        grounded: true,
        provider: 'stub',
        model: 'stub-1.0',
      } satisfies AssistantChatResponse,
    });
    renderWithProviders(<AssistantChatPage />);

    expect(await screen.findByText('AI Assistant')).toBeInTheDocument();
    expect(screen.getByText('AI can make mistakes — check the lesson material when an answer matters.')).toBeInTheDocument();
    expect(screen.getByText('React Basics')).toBeInTheDocument();

    const questionInput = screen.getByLabelText('Your question');
    fireEvent.change(questionInput, { target: { value: 'What are variables?' } });
    fireEvent.click(screen.getByRole('button', { name: /Ask/ }));

    await waitFor(() => {
      expect(
        screen.getByText('Variables store values, and constants cannot be reassigned.'),
      ).toBeInTheDocument();
    });
    expect(screen.getByText('Variables — React Basics')).toBeInTheDocument();
    expect(screen.queryByText('Ungrounded — not from your course material')).not.toBeInTheDocument();
  });
});
