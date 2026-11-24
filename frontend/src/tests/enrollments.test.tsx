import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { LessonPlayerPage } from '@/pages/LessonPlayerPage';
import { MyLearningPage } from '@/pages/MyLearningPage';
import { extractVimeoVideoId, extractYouTubeVideoId, toVideoEmbed } from '@/lib/video';
import type {
  CourseProgressResponse,
  CurriculumResponse,
  Enrollment,
  EnrollmentListResponse,
  EnrollmentStatusResponse,
} from '@/types/api';

const sampleEnrollment: Enrollment = {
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
};

const emptyEnrollmentList: EnrollmentListResponse = {
  enrollments: [],
  pagination: {
    page: 1,
    limit: 50,
    totalItems: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  },
};

vi.mock('@/services/enrollment.service', () => ({
  listMyEnrollments: vi.fn(async (): Promise<EnrollmentListResponse> => ({
    enrollments: [sampleEnrollment],
    pagination: {
      page: 1,
      limit: 50,
      totalItems: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  })),
  getCourseEnrollment: vi.fn(
    async (): Promise<EnrollmentStatusResponse> => ({
      enrolled: true,
      enrollment: sampleEnrollment,
    }),
  ),
  getCourseProgress: vi.fn(
    async (): Promise<CourseProgressResponse> => ({
      course: { id: 'course-1', title: 'React Basics', slug: 'react-basics' },
      enrollmentStatus: 'active',
      totalLessons: 2,
      completedLessons: 1,
      progressPercentage: 50,
      lessons: [
        {
          lessonId: 'lesson-1',
          sectionId: 'section-1',
          title: 'Welcome',
          type: 'text',
          durationSeconds: 120,
          order: 0,
          status: 'completed',
          lastPositionSeconds: 0,
        },
        {
          lessonId: 'lesson-2',
          sectionId: 'section-1',
          title: 'Setup',
          type: 'text',
          durationSeconds: 180,
          order: 1,
          status: 'not_started',
          lastPositionSeconds: 0,
        },
      ],
    }),
  ),
  getLessonContent: vi.fn(async () => ({
    lesson: {
      id: 'lesson-2',
      title: 'Setup',
      type: 'text',
      content: 'Install the tools first.',
      durationSeconds: 180,
      order: 1,
      createdAt: '2026-11-23T10:00:00.000Z',
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
  })),
  updateLessonProgress: vi.fn(async () => ({})),
  enrollInCourse: vi.fn(async () => ({ enrollment: sampleEnrollment })),
  withdrawFromCourse: vi.fn(async () => ({ enrollment: sampleEnrollment })),
}));

vi.mock('@/services/course.service', () => ({
  getCourse: vi.fn(async () => ({
    course: {
      id: 'course-1',
      title: 'React Basics',
      slug: 'react-basics',
      description: 'Learn React from zero to a working app.',
      category: { id: 'cat-1', name: 'Web Development', slug: 'web-development' },
      instructor: { id: 'user-1', name: 'Ayesha Khan', bio: 'Frontend instructor.' },
      difficulty: 'beginner',
      language: 'English',
      learningObjectives: ['Build React components'],
      prerequisites: [],
      tags: ['react'],
      price: 0,
      isFree: true,
      status: 'published',
      lessonCount: 2,
      sectionCount: 1,
      totalDurationSeconds: 300,
      createdAt: '2026-11-23T10:00:00.000Z',
      updatedAt: '2026-11-23T10:00:00.000Z',
    },
  })),
  getCourseCurriculum: vi.fn(
    async (): Promise<CurriculumResponse> => ({
      course: { id: 'course-1', title: 'React Basics', slug: 'react-basics', status: 'published' },
      sections: [
        {
          id: 'section-1',
          title: 'Getting Started',
          order: 0,
          lessonCount: 2,
          totalDurationSeconds: 300,
          lessons: [
            {
              id: 'lesson-1',
              title: 'Welcome',
              type: 'text',
              durationSeconds: 120,
              order: 0,
              createdAt: '2026-11-23T10:00:00.000Z',
              updatedAt: '2026-11-23T10:00:00.000Z',
            },
            {
              id: 'lesson-2',
              title: 'Setup',
              type: 'text',
              durationSeconds: 180,
              order: 1,
              createdAt: '2026-11-23T10:00:00.000Z',
              updatedAt: '2026-11-23T10:00:00.000Z',
            },
          ],
        },
      ],
    }),
  ),
}));

function renderWithProviders(element: React.ReactElement): void {
  const testQueryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={testQueryClient}>
      <MemoryRouter>{element}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('video URL helpers', () => {
  it('extracts YouTube ids from watch, youtu.be, shorts and embed URLs', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(extractYouTubeVideoId('https://example.com/video.mp4')).toBeNull();
    expect(extractYouTubeVideoId('not-a-url')).toBeNull();
  });

  it('extracts Vimeo ids and builds privacy-enhanced YouTube embeds', () => {
    expect(extractVimeoVideoId('https://vimeo.com/123456789')).toBe('123456789');
    expect(extractVimeoVideoId('https://player.vimeo.com/video/123456789')).toBe('123456789');
    expect(extractVimeoVideoId('https://www.youtube.com/watch?v=abc')).toBeNull();

    const youTube = toVideoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(youTube.platform).toBe('youtube');
    expect(youTube.embedUrl).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(youTube.embedUrl).toContain('enablejsapi=1');

    const vimeo = toVideoEmbed('https://vimeo.com/123456789');
    expect(vimeo.platform).toBe('vimeo');
    expect(vimeo.embedUrl).toBe('https://player.vimeo.com/video/123456789');
  });
});

describe('MyLearningPage', () => {
  it('renders enrolled courses with real progress and a continue link', async () => {
    renderWithProviders(<MyLearningPage />);

    await waitFor(() => {
      expect(screen.getByText('React Basics')).toBeDefined();
    });
    expect(screen.getByText('50%')).toBeDefined();
    expect(screen.getByText(/1 of 2 lessons completed/)).toBeDefined();
    expect(screen.getByText(/Next: Setup/)).toBeDefined();
    const continueLink = screen.getByRole('link', { name: /Continue learning/ });
    expect(continueLink.getAttribute('href')).toBe('/courses/course-1/learn/lesson-2');
  });

  it('shows the honest empty state when nothing is enrolled', async () => {
    const enrollmentService = await import('@/services/enrollment.service');
    vi.mocked(enrollmentService.listMyEnrollments).mockResolvedValueOnce(
      emptyEnrollmentList,
    );
    renderWithProviders(<MyLearningPage />);

    await waitFor(() => {
      expect(screen.getByText('You are not enrolled in any courses yet')).toBeDefined();
    });
    expect(screen.getByRole('link', { name: /Browse courses/ })).toBeDefined();
  });
});

describe('LessonPlayerPage', () => {
  it('renders the first incomplete text lesson with progress and navigation', async () => {
    renderWithProviders(<LessonPlayerPage />);

    await waitFor(() => {
      expect(screen.getByText('Install the tools first.')).toBeDefined();
    });
    expect(screen.getByText('1 of 2 lessons completed · 50%')).toBeDefined();
    expect(screen.getByRole('button', { name: /Mark as complete/ })).toBeDefined();
    expect(screen.getByRole('button', { name: /Previous/ })).toBeDefined();
    expect(screen.getByRole('button', { name: /Next/ })).toBeDefined();
  });
});
