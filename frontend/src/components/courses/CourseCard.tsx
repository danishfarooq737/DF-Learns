import { BookOpen, Clock, Layers, PlayCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { Course, CourseStatus } from '@/types/api';
import type { ReactElement } from 'react';

const STATUS_BADGE_VARIANT: Record<CourseStatus, 'default' | 'secondary' | 'success' | 'destructive' | 'outline'> = {
  draft: 'secondary',
  submitted: 'default',
  approved: 'success',
  published: 'success',
  archived: 'outline',
};

export const STATUS_LABELS: Record<CourseStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  approved: 'Approved',
  published: 'Published',
  archived: 'Archived',
};

const DIFFICULTY_LABELS: Record<Course['difficulty'], string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

/** Formats seconds as "1h 20m" or "45m" — used for course durations. */
export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

/** Status badge for course cards and management lists. */
export function CourseStatusBadge({ status }: { status: CourseStatus }): ReactElement {
  return <Badge variant={STATUS_BADGE_VARIANT[status]}>{STATUS_LABELS[status]}</Badge>;
}

/**
 * Course card for the public catalog and management lists. Shows real
 * data only — no ratings or reviews anywhere (there is no such data).
 */
export function CourseCard({ course }: { course: Course }): ReactElement {
  return (
    <Card className="flex h-full flex-col overflow-hidden hover:-translate-y-0.5 hover:shadow-md">
      {course.thumbnailUrl !== undefined ? (
        <img
          src={course.thumbnailUrl}
          alt=""
          className="h-40 w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-40 w-full items-center justify-center bg-muted">
          <BookOpen className="size-10 text-muted-foreground" aria-hidden="true" />
        </div>
      )}
      <CardHeader className="space-y-2 pb-2">
        <div className="flex items-start justify-between gap-2">
          <Badge variant="secondary">{course.category.name}</Badge>
          <CourseStatusBadge status={course.status} />
        </div>
        <Link
          to={`/courses/${course.id}`}
          className="font-display text-lg font-bold leading-snug hover:underline"
        >
          {course.title}
        </Link>
        <p className="text-sm text-muted-foreground">by {course.instructor.name}</p>
      </CardHeader>
      <CardContent className="mt-auto space-y-3 pt-2">
        <p className="line-clamp-2 text-sm text-muted-foreground">{course.description}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Layers className="size-3.5" aria-hidden="true" />
            {course.sectionCount} {course.sectionCount === 1 ? 'section' : 'sections'}
          </span>
          <span className="inline-flex items-center gap-1">
            <PlayCircle className="size-3.5" aria-hidden="true" />
            {course.lessonCount} {course.lessonCount === 1 ? 'lesson' : 'lessons'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3.5" aria-hidden="true" />
            {formatDuration(course.totalDurationSeconds)}
          </span>
          <span>{DIFFICULTY_LABELS[course.difficulty]}</span>
        </div>
        <div className="flex items-center justify-between pt-1">
          <span className="font-display text-base font-bold">
            {course.isFree ? 'Free' : `$${course.price}`}
          </span>
          <Link
            to={`/courses/${course.id}`}
            className="text-sm font-medium text-primary hover:underline"
          >
            View course
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
