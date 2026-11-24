import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CourseCard } from '@/components/courses/CourseCard';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CoursesPage } from '@/pages/CoursesPage';
import { MyCoursesPage } from '@/pages/MyCoursesPage';
import { courseFormSchema, lessonFormSchema } from '@/schemas/course';
import type { Course, CourseListResponse } from '@/types/api';

const sampleCourse: Course = {
  id: 'course-1',
  title: 'React Basics',
  slug: 'react-basics',
  description: 'Learn React from zero to a working app.',
  category: { id: 'cat-1', name: 'Web Development', slug: 'web-development' },
  instructor: { id: 'user-1', name: 'Ayesha Khan', bio: 'Frontend instructor.' },
  difficulty: 'beginner',
  language: 'English',
  learningObjectives: ['Build React components'],
  prerequisites: ['Basic JavaScript'],
  tags: ['react'],
  price: 0,
  isFree: true,
  status: 'published',
  lessonCount: 12,
  sectionCount: 3,
  totalDurationSeconds: 5400,
  createdAt: '2026-11-23T10:00:00.000Z',
  updatedAt: '2026-11-23T10:00:00.000Z',
};

const paidCourse: Course = {
  ...sampleCourse,
  id: 'course-2',
  title: 'Advanced Node.js',
  slug: 'advanced-node',
  price: 49,
  isFree: false,
  status: 'draft',
  lessonCount: 8,
  sectionCount: 2,
  totalDurationSeconds: 3600,
};

vi.mock('@/services/course.service', () => ({
  listPublicCourses: vi.fn(
    async (): Promise<CourseListResponse> => ({
      courses: [sampleCourse, paidCourse],
      pagination: {
        page: 1,
        limit: 12,
        totalItems: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    }),
  ),
  listCategories: vi.fn(async () => ({
    categories: [sampleCourse.category],
  })),
  listMyCourses: vi.fn(
    async (): Promise<CourseListResponse> => ({
      courses: [paidCourse],
      pagination: {
        page: 1,
        limit: 12,
        totalItems: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    }),
  ),
  transitionCourse: vi.fn(async () => ({ course: paidCourse })),
  deleteCourse: vi.fn(async () => ({ deleted: true })),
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

describe('courseFormSchema', () => {
  it('accepts a valid course and rejects a short title, a negative price and an http thumbnail', () => {
    const valid = courseFormSchema.safeParse({
      title: 'React Basics',
      description: 'Learn React from zero to a working app.',
      thumbnailUrl: '',
      categoryId: 'cat-1',
      difficulty: 'beginner',
      language: 'English',
      learningObjectives: ['Build components'],
      prerequisites: [],
      tags: ['react'],
      price: 0,
    });
    expect(valid.success).toBe(true);

    expect(
      courseFormSchema.safeParse({
        title: 'AB',
        description: 'Learn React from zero to a working app.',
        categoryId: 'cat-1',
        difficulty: 'beginner',
        language: 'English',
        learningObjectives: [],
        prerequisites: [],
        tags: [],
        price: 0,
      }).success,
    ).toBe(false);

    expect(
      courseFormSchema.safeParse({
        title: 'React Basics',
        description: 'Learn React from zero to a working app.',
        categoryId: 'cat-1',
        difficulty: 'beginner',
        language: 'English',
        learningObjectives: [],
        prerequisites: [],
        tags: [],
        price: -5,
      }).success,
    ).toBe(false);

    expect(
      courseFormSchema.safeParse({
        title: 'React Basics',
        description: 'Learn React from zero to a working app.',
        thumbnailUrl: 'http://cdn.example.com/cover.jpg',
        categoryId: 'cat-1',
        difficulty: 'beginner',
        language: 'English',
        learningObjectives: [],
        prerequisites: [],
        tags: [],
        price: 0,
      }).success,
    ).toBe(false);
  });
});

describe('lessonFormSchema', () => {
  it('accepts a YouTube video lesson and rejects off-allowlist and javascript: URLs', () => {
    const base = {
      title: 'Watch this',
      description: '',
      durationSeconds: 300,
    };
    expect(
      lessonFormSchema.safeParse({
        ...base,
        type: 'video',
        content: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      }).success,
    ).toBe(true);
    expect(
      lessonFormSchema.safeParse({ ...base, type: 'video', content: 'https://example.com/v.mp4' })
        .success,
    ).toBe(false);
    expect(
      lessonFormSchema.safeParse({ ...base, type: 'video', content: 'javascript:alert(1)' })
        .success,
    ).toBe(false);
    expect(
      lessonFormSchema.safeParse({
        ...base,
        type: 'resource',
        content: 'https://cdn.example.com/file.pdf',
      }).success,
    ).toBe(true);
    expect(
      lessonFormSchema.safeParse({ ...base, type: 'resource', content: 'http://cdn.example.com/f.pdf' })
        .success,
    ).toBe(false);
  });
});

describe('CourseCard', () => {
  it('renders the title, instructor, free price and real stats — never fake ratings', () => {
    renderWithProviders(<CourseCard course={sampleCourse} />);

    expect(screen.getByText('React Basics')).toBeInTheDocument();
    expect(screen.getByText('by Ayesha Khan')).toBeInTheDocument();
    expect(screen.getByText('Free')).toBeInTheDocument();
    expect(screen.getByText(/3 sections/)).toBeInTheDocument();
    expect(screen.getByText(/12 lessons/)).toBeInTheDocument();
    expect(screen.queryByText(/rating|stars|★/i)).not.toBeInTheDocument();
  });

  it('shows the price for a paid course', () => {
    renderWithProviders(<CourseCard course={paidCourse} />);

    expect(screen.getByText('$49')).toBeInTheDocument();
  });
});

describe('CoursesPage', () => {
  it('renders the catalog from the mocked service with search and filters', async () => {
    renderWithProviders(<CoursesPage />);

    await waitFor(() => {
      expect(screen.getByText('React Basics')).toBeInTheDocument();
    });
    expect(screen.getByText('Advanced Node.js')).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search courses' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Filter by category' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sort courses' })).toBeInTheDocument();
  });
});

describe('MyCoursesPage', () => {
  it('lists the instructor\'s own courses with status badges and workflow actions', async () => {
    renderWithProviders(<MyCoursesPage />);

    await waitFor(() => {
      expect(screen.getByText('Advanced Node.js')).toBeInTheDocument();
    });
    expect(screen.getAllByText('Draft').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'New course' })).toHaveAttribute(
      'href',
      '/my-courses/new',
    );
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });
});

describe('ConfirmDialog', () => {
  it('renders the dialog and calls onConfirm / onCancel', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Delete course"
        description="This cannot be undone."
        confirmLabel="Delete course"
        destructive
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByRole('alertdialog', { name: 'Delete course' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete course' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when closed', () => {
    render(
      <ConfirmDialog
        open={false}
        title="Delete course"
        description="This cannot be undone."
        confirmLabel="Delete course"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
