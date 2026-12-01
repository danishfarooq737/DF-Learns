import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ForumPage } from '@/pages/ForumPage';
import { GamificationPage } from '@/pages/GamificationPage';
import { NotesPage } from '@/pages/NotesPage';
import { apiRequest } from '@/lib/api-client';
import * as forumService from '@/services/forum.service';
import * as gamificationService from '@/services/gamification.service';
import * as notesService from '@/services/notes.service';
import type {
  AuthUser,
  ForumThreadListResponse,
  GamificationSummaryResponse,
  LeaderboardResponse,
  LessonBookmarkListResponse,
  LessonNoteListResponse,
} from '@/types/api';

/**
 * Frontend engagement tests: services are verified against a mocked
 * api-client (URLs + methods), and the forum, achievements and notes
 * pages are verified as components with mocked services — no network
 * is involved.
 */

vi.mock('@/lib/api-client', () => ({
  apiRequest: vi.fn(),
  apiDownload: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
}));

const mockAuthUser: AuthUser = {
  id: 'student-1',
  name: 'Danish Farooq',
  email: 'danish@dflearn.dev',
  role: 'student',
  emailVerified: true,
  status: 'active',
  createdAt: '2026-11-23T12:00:00.000Z',
  updatedAt: '2026-11-23T12:00:00.000Z',
};

vi.mock('@/features/auth/auth-context', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    isAuthenticated: true,
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

const mockedApiRequest = vi.mocked(apiRequest);

beforeEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  mockAuthUser.role = 'student';
});

function renderWithProviders(children: React.ReactNode): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/courses/course-1/forum']}>
        <Routes>
          <Route path="/courses/:courseId/forum" element={children} />
          <Route path="*" element={children} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const sampleThreads: ForumThreadListResponse = {
  threads: [
    {
      id: 'thread-1',
      courseId: 'course-1',
      title: 'How do hooks work?',
      body: 'I am stuck on useEffect.',
      author: { id: 'student-1', name: 'Danish Farooq' },
      isLocked: false,
      replyCount: 2,
      createdAt: '2026-11-25T10:00:00.000Z',
      updatedAt: '2026-11-25T10:00:00.000Z',
    },
    {
      id: 'thread-2',
      courseId: 'course-1',
      title: 'Locked discussion',
      body: 'Locked by the instructor.',
      author: { id: 'instructor-1', name: 'Ayesha Khan' },
      isLocked: true,
      replyCount: 0,
      createdAt: '2026-11-25T09:00:00.000Z',
      updatedAt: '2026-11-25T09:00:00.000Z',
    },
  ],
  pagination: {
    page: 1,
    limit: 12,
    totalItems: 2,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

const sampleSummary: GamificationSummaryResponse = {
  summary: {
    user: { id: 'student-1', name: 'Danish Farooq' },
    points: 30,
    lessonsCompletedCount: 1,
    quizzesPassedCount: 1,
    currentStreak: 3,
    longestStreak: 5,
    badges: ['first_lesson', 'first_quiz'],
  },
};

const sampleLeaderboard: LeaderboardResponse = {
  leaderboard: [
    {
      rank: 1,
      user: { id: 'student-2', name: 'Sara Ahmed' },
      points: 50,
      currentStreak: 4,
      badges: ['first_lesson'],
    },
    {
      rank: 2,
      user: { id: 'student-1', name: 'Danish Farooq' },
      points: 30,
      currentStreak: 3,
      badges: ['first_lesson', 'first_quiz'],
    },
  ],
};

const sampleNotes: LessonNoteListResponse = {
  notes: [
    {
      id: 'note-1',
      lessonId: 'lesson-1',
      lessonTitle: 'Welcome',
      courseId: 'course-1',
      content: 'Remember the hook rules.',
      createdAt: '2026-11-25T10:00:00.000Z',
      updatedAt: '2026-11-25T11:00:00.000Z',
    },
  ],
  pagination: {
    page: 1,
    limit: 12,
    totalItems: 1,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

const sampleBookmarks: LessonBookmarkListResponse = {
  bookmarks: [
    {
      id: 'bookmark-1',
      lessonId: 'lesson-1',
      lessonTitle: 'Welcome',
      courseId: 'course-1',
      createdAt: '2026-11-25T10:00:00.000Z',
    },
  ],
  pagination: {
    page: 1,
    limit: 12,
    totalItems: 1,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

describe('engagement services', () => {
  it('calls the forum endpoints with the right paths and methods', async () => {
    mockedApiRequest.mockResolvedValueOnce(sampleThreads);
    await forumService.listCourseThreads('course-1');
    expect(mockedApiRequest).toHaveBeenCalledWith('/courses/course-1/forum/threads');

    mockedApiRequest.mockResolvedValueOnce({ thread: sampleThreads.threads[0] });
    await forumService.createCourseThread('course-1', {
      title: 'New thread',
      body: 'Body.',
    });
    expect(mockedApiRequest).toHaveBeenCalledWith('/courses/course-1/forum/threads', {
      method: 'POST',
      body: JSON.stringify({ title: 'New thread', body: 'Body.' }),
    });

    mockedApiRequest.mockResolvedValueOnce({ thread: sampleThreads.threads[0] });
    await forumService.setThreadLocked('course-1', 'thread-1', true);
    expect(mockedApiRequest).toHaveBeenCalledWith(
      '/courses/course-1/forum/threads/thread-1/lock',
      { method: 'POST', body: JSON.stringify({ isLocked: true }) },
    );
  });

  it('calls the gamification and notes endpoints with the right paths', async () => {
    mockedApiRequest.mockResolvedValueOnce(sampleSummary);
    await gamificationService.getMyGamificationSummary();
    expect(mockedApiRequest).toHaveBeenCalledWith('/gamification/my');

    mockedApiRequest.mockResolvedValueOnce(sampleLeaderboard);
    await gamificationService.getLeaderboard(5);
    expect(mockedApiRequest).toHaveBeenCalledWith('/gamification/leaderboard?limit=5');

    mockedApiRequest.mockResolvedValueOnce({ note: sampleNotes.notes[0] });
    await notesService.saveLessonNote('lesson-1', 'course-1', 'A note.');
    expect(mockedApiRequest).toHaveBeenCalledWith('/lessons/lesson-1/notes', {
      method: 'POST',
      body: JSON.stringify({ content: 'A note.', courseId: 'course-1' }),
    });

    mockedApiRequest.mockResolvedValueOnce({ bookmarked: true, bookmark: null });
    await notesService.getBookmarkStatus('lesson-1');
    expect(mockedApiRequest).toHaveBeenCalledWith('/lessons/lesson-1/bookmarks');

    mockedApiRequest.mockResolvedValueOnce(sampleBookmarks);
    await notesService.listMyBookmarks();
    expect(mockedApiRequest).toHaveBeenCalledWith('/bookmarks/my');
  });
});

describe('ForumPage', () => {
  it('lists threads with reply counts and lock state', async () => {
    vi.spyOn(forumService, 'listCourseThreads').mockResolvedValue(sampleThreads);
    renderWithProviders(<ForumPage />);

    expect(await screen.findByText('How do hooks work?')).toBeInTheDocument();
    expect(screen.getByText(/2 replies/)).toBeInTheDocument();
    expect(screen.getByText('Locked discussion')).toBeInTheDocument();
    expect(screen.getByText(/· Locked/)).toBeInTheDocument();
  });

  it('shows an honest empty state when there are no threads', async () => {
    vi.spyOn(forumService, 'listCourseThreads').mockResolvedValue({
      threads: [],
      pagination: sampleThreads.pagination,
    });
    renderWithProviders(<ForumPage />);

    expect(await screen.findByText('No threads yet')).toBeInTheDocument();
  });

  it('creates a thread from the form', async () => {
    vi.spyOn(forumService, 'listCourseThreads').mockResolvedValue({
      threads: [],
      pagination: sampleThreads.pagination,
    });
    const createSpy = vi
      .spyOn(forumService, 'createCourseThread')
      .mockResolvedValue({ thread: sampleThreads.threads[0] as never });
    renderWithProviders(<ForumPage />);

    await screen.findByText('No threads yet');
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'How do hooks work?' },
    });
    fireEvent.change(screen.getByLabelText('Details'), {
      target: { value: 'I am stuck on useEffect.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create thread/ }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('course-1', {
        title: 'How do hooks work?',
        body: 'I am stuck on useEffect.',
      });
    });
  });
});

describe('GamificationPage', () => {
  it('shows points, streak, badges and the leaderboard in order', async () => {
    vi.spyOn(gamificationService, 'getMyGamificationSummary').mockResolvedValue(sampleSummary);
    vi.spyOn(gamificationService, 'getLeaderboard').mockResolvedValue(sampleLeaderboard);
    renderWithProviders(<GamificationPage />);

    expect(await screen.findByText('30')).toBeInTheDocument();
    expect(screen.getByText('3 days')).toBeInTheDocument();
    expect(screen.getByText('First lesson completed')).toBeInTheDocument();
    expect(screen.getByText('First quiz passed')).toBeInTheDocument();
    expect(screen.getByText('Sara Ahmed')).toBeInTheDocument();
    expect(screen.getByText('50 pts')).toBeInTheDocument();
    const leaderboardItems = screen.getAllByRole('listitem');
    expect(leaderboardItems[0]).toHaveTextContent('Sara Ahmed');
    expect(leaderboardItems[1]).toHaveTextContent('Danish Farooq');
  });

  it('shows the no-badge message for a fresh user', async () => {
    vi.spyOn(gamificationService, 'getMyGamificationSummary').mockResolvedValue({
      summary: {
        user: { id: 'student-1', name: 'Danish Farooq' },
        points: 0,
        lessonsCompletedCount: 0,
        quizzesPassedCount: 0,
        currentStreak: 0,
        longestStreak: 0,
        badges: [],
      },
    });
    vi.spyOn(gamificationService, 'getLeaderboard').mockResolvedValue({ leaderboard: [] });
    renderWithProviders(<GamificationPage />);

    expect(await screen.findByText(/No badges yet/)).toBeInTheDocument();
    expect(screen.getByText(/No one has earned points yet/)).toBeInTheDocument();
  });
});

describe('NotesPage', () => {
  it('lists the student’s notes and bookmarks with lesson titles', async () => {
    vi.spyOn(notesService, 'listMyNotes').mockResolvedValue(sampleNotes);
    vi.spyOn(notesService, 'listMyBookmarks').mockResolvedValue(sampleBookmarks);
    renderWithProviders(<NotesPage />);

    expect(await screen.findByText('Remember the hook rules.')).toBeInTheDocument();
    expect(screen.getByText(/Welcome · Saved/)).toBeInTheDocument();
    expect(screen.getByText('Welcome')).toBeInTheDocument();
  });

  it('shows empty states when there are no notes or bookmarks', async () => {
    vi.spyOn(notesService, 'listMyNotes').mockResolvedValue({
      notes: [],
      pagination: sampleNotes.pagination,
    });
    vi.spyOn(notesService, 'listMyBookmarks').mockResolvedValue({
      bookmarks: [],
      pagination: sampleBookmarks.pagination,
    });
    renderWithProviders(<NotesPage />);

    expect(await screen.findByText('No notes yet')).toBeInTheDocument();
    expect(screen.getByText('No bookmarks yet')).toBeInTheDocument();
  });

  it('deletes a note when its delete button is clicked', async () => {
    vi.spyOn(notesService, 'listMyNotes').mockResolvedValue(sampleNotes);
    vi.spyOn(notesService, 'listMyBookmarks').mockResolvedValue(sampleBookmarks);
    const deleteSpy = vi.spyOn(notesService, 'deleteLessonNote').mockResolvedValue(undefined);
    renderWithProviders(<NotesPage />);

    await screen.findByText('Remember the hook rules.');
    fireEvent.click(screen.getByRole('button', { name: 'Delete note' }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('note-1');
    });
  });
});
