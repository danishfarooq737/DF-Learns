import { useState, type ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Search } from 'lucide-react';
import { CourseCard } from '@/components/courses/CourseCard';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { listCategories, listPublicCourses } from '@/services/course.service';
import type { CourseDifficulty, CourseSort } from '@/types/api';

const SORT_OPTIONS: Array<{ value: CourseSort; label: string }> = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'priceAsc', label: 'Price: low to high' },
  { value: 'priceDesc', label: 'Price: high to low' },
];

const DIFFICULTY_OPTIONS: Array<{ value: CourseDifficulty | ''; label: string }> = [
  { value: '', label: 'All levels' },
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

const PRICE_OPTIONS: Array<{ value: '' | 'free' | 'paid'; label: string }> = [
  { value: '', label: 'Any price' },
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
];

/**
 * Public course catalog: published courses only, with debounced search,
 * category / difficulty / price filters, sorting and pagination.
 */
export function CoursesPage(): ReactElement {
  const [searchText, setSearchText] = useState('');
  const [categorySlug, setCategorySlug] = useState('');
  const [difficulty, setDifficulty] = useState<CourseDifficulty | ''>('');
  const [priceFilter, setPriceFilter] = useState<'' | 'free' | 'paid'>('');
  const [sort, setSort] = useState<CourseSort>('newest');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(searchText, 400);

  const categoriesQuery = useQuery({
    queryKey: ['categories', 'public'],
    queryFn: listCategories,
    retry: false,
  });

  const catalogQuery = useQuery({
    queryKey: ['courses', 'catalog', debouncedSearch, categorySlug, difficulty, priceFilter, sort, page],
    queryFn: () =>
      listPublicCourses({
        q: debouncedSearch === '' ? undefined : debouncedSearch,
        category: categorySlug === '' ? undefined : categorySlug,
        difficulty: difficulty === '' ? undefined : difficulty,
        price: priceFilter === '' ? undefined : priceFilter,
        sort,
        page,
        limit: 12,
      }),
    retry: false,
  });

  const resetPageAndSet = (setter: () => void): void => {
    setPage(1);
    setter();
  };

  const courses = catalogQuery.data?.courses ?? [];
  const pagination = catalogQuery.data?.pagination;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Courses</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Browse published courses from our instructors.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            placeholder="Search courses…"
            aria-label="Search courses"
            value={searchText}
            onChange={(event) => resetPageAndSet(() => setSearchText(event.target.value))}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter by category"
            value={categorySlug}
            onChange={(event) => resetPageAndSet(() => setCategorySlug(event.target.value))}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">All categories</option>
            {(categoriesQuery.data?.categories ?? []).map((category) => (
              <option key={category.id} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by difficulty"
            value={difficulty}
            onChange={(event) =>
              resetPageAndSet(() => setDifficulty(event.target.value as CourseDifficulty | ''))
            }
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            {DIFFICULTY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by price"
            value={priceFilter}
            onChange={(event) =>
              resetPageAndSet(() => setPriceFilter(event.target.value as '' | 'free' | 'paid'))
            }
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            {PRICE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort courses"
            value={sort}
            onChange={(event) => resetPageAndSet(() => setSort(event.target.value as CourseSort))}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {catalogQuery.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading courses">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-72 w-full" />
          ))}
        </div>
      ) : catalogQuery.isError ? (
        <EmptyState
          icon={BookOpen}
          title="Could not load courses"
          description="Something went wrong while loading the catalog. Please try again."
          action={<Button onClick={() => void catalogQuery.refetch()}>Retry</Button>}
        />
      ) : courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No courses found"
          description="No published courses match your search. Try a different search or clear the filters."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
          {pagination !== undefined && pagination.totalPages > 1 ? (
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Page {pagination.page} of {pagination.totalPages} ({pagination.totalItems} courses)
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={!pagination.hasPreviousPage}
                  onClick={() => setPage((currentPage) => currentPage - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={!pagination.hasNextPage}
                  onClick={() => setPage((currentPage) => currentPage + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
