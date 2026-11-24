import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Lock,
  SearchX,
  Video,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDuration } from '@/components/courses/CourseCard';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useYouTubePlayer } from '@/hooks/use-youtube-player';
import { toVideoEmbed } from '@/lib/video';
import { getCourse, getCourseCurriculum } from '@/services/course.service';
import {
  generateLessonSummary,
  getLessonSummary,
  refreshLessonSummary,
} from '@/services/ai.service';
import {
  enrollInCourse,
  getCourseEnrollment,
  getCourseProgress,
  getLessonContent,
  updateLessonProgress,
} from '@/services/enrollment.service';
import { ApiError } from '@/lib/api-client';
import type { CourseProgressLesson, Lesson } from '@/types/api';
import type { ReactElement } from 'react';

const LESSON_TYPE_ICONS: Record<Lesson['type'], typeof Video> = {
  video: Video,
  text: FileText,
  resource: BookOpen,
  external: ExternalLink,
};

const LESSON_TYPE_LABELS: Record<Lesson['type'], string> = {
  video: 'Video',
  text: 'Reading',
  resource: 'Resource',
  external: 'External link',
};

/** Renders plain lesson text as paragraphs (no raw HTML is ever injected). */
function LessonText({ content }: { content: string }): ReactElement {
  const paragraphs = content
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
  return (
    <div className="space-y-4 text-sm leading-relaxed">
      {paragraphs.map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </div>
  );
}

/** The video player: YouTube API player when available, plain embed otherwise. */
function LessonVideoPlayer({
  lesson,
  initialPositionSeconds,
  onPositionChange,
}: {
  lesson: Lesson;
  initialPositionSeconds: number;
  onPositionChange: (positionSeconds: number) => void;
}): ReactElement {
  const embed = useMemo(() => toVideoEmbed(lesson.content ?? ''), [lesson.content]);
  const { isPlayerReady } = useYouTubePlayer({
    videoId: embed.platform === 'youtube' ? embed.videoId : null,
    initialPositionSeconds,
    onPositionChange,
  });

  if (embed.platform === 'youtube' && embed.videoId !== null) {
    return (
      <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
        <div
          id={`youtube-player-${embed.videoId}`}
          className="h-full w-full"
          aria-label={`Video player: ${lesson.title}`}
        />
        {!isPlayerReady ? (
          <p className="sr-only">Loading video player…</p>
        ) : null}
      </div>
    );
  }
  return (
    <div className="aspect-video w-full overflow-hidden rounded-lg bg-black">
      <iframe
        src={embed.embedUrl}
        title={lesson.title}
        className="h-full w-full"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}

/**
 * AI lesson summary card (Sprint 6). The summary is cached per lesson
 * on the server, so opening the lesson again does not re-call the AI.
 * Video lessons are summarized from the title and description only —
 * there is no transcript — and the card says so honestly.
 */
function LessonSummaryCard({
  courseId,
  lesson,
}: {
  courseId: string;
  lesson: Lesson;
}): ReactElement {
  const queryClient = useQueryClient();
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['courses', 'summary', courseId, lesson.id],
    queryFn: () => getLessonSummary(courseId, lesson.id),
    retry: false,
  });

  const invalidateSummary = async (): Promise<void> => {
    await queryClient.invalidateQueries({
      queryKey: ['courses', 'summary', courseId, lesson.id],
    });
  };

  const generateMutation = useMutation({
    mutationFn: () => generateLessonSummary(courseId, lesson.id),
    onSuccess: () => {
      setSummaryError(null);
      void invalidateSummary();
    },
    onError: (error: unknown) => {
      setSummaryError(
        error instanceof ApiError ? error.message : 'Could not generate the summary',
      );
    },
  });

  const refreshMutation = useMutation({
    mutationFn: () => refreshLessonSummary(courseId, lesson.id),
    onSuccess: () => {
      setSummaryError(null);
      void invalidateSummary();
    },
    onError: (error: unknown) => {
      setSummaryError(
        error instanceof ApiError ? error.message : 'Could not refresh the summary',
      );
    },
  });

  const summary = summaryQuery.data?.summary;
  const isBusy = generateMutation.isPending || refreshMutation.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          AI summary
          <Badge variant="outline">AI-generated</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {summaryQuery.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : summary === undefined || summary.summary === null ? (
          <p className="text-sm text-muted-foreground">
            No summary for this lesson yet — generate one to get the key points at a glance.
          </p>
        ) : (
          <>
            <p className="text-sm leading-relaxed">{summary.summary}</p>
            <p className="text-xs text-muted-foreground">
              {lesson.type === 'video'
                ? 'Summarized from the lesson title and description — video lessons have no transcript. '
                : 'Summarized from the lesson text. '}
              {summary.generatedAt !== null
                ? `Generated ${new Date(summary.generatedAt).toLocaleString()}.`
                : ''}
            </p>
          </>
        )}
        {summaryError !== null ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {summaryError}
          </p>
        ) : null}
        <div className="flex gap-2">
          {summary !== undefined && summary.summary !== null ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => refreshMutation.mutate()}
              disabled={isBusy}
            >
              {refreshMutation.isPending ? 'Refreshing…' : 'Refresh summary'}
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => generateMutation.mutate()}
              disabled={isBusy || summaryQuery.isPending}
            >
              {generateMutation.isPending ? 'Generating…' : 'Generate summary'}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Lesson player for enrolled students: video / text / resource content,
 * resume position for YouTube videos, mark-as-complete, and prev/next
 * navigation through the course. Non-enrolled users see an enroll
 * prompt instead of the content — the backend enforces the same rule.
 */
export function LessonPlayerPage(): ReactElement {
  const { courseId, lessonId } = useParams<{ courseId: string; lessonId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [isEnrollError, setIsEnrollError] = useState<string | null>(null);
  const lastSavedPositionRef = useRef(0);

  const courseQuery = useQuery({
    queryKey: ['courses', 'detail', courseId],
    queryFn: () => getCourse(courseId as string),
    retry: false,
  });

  const curriculumQuery = useQuery({
    queryKey: ['courses', 'curriculum', courseId],
    queryFn: () => getCourseCurriculum(courseId as string),
    retry: false,
    enabled: courseQuery.isSuccess,
  });

  const enrollmentQuery = useQuery({
    queryKey: ['courses', 'enrollment', courseId],
    queryFn: () => getCourseEnrollment(courseId as string),
    retry: false,
    enabled: courseQuery.isSuccess,
  });

  const progressQuery = useQuery({
    queryKey: ['courses', 'progress', courseId],
    queryFn: () => getCourseProgress(courseId as string),
    retry: false,
    enabled: enrollmentQuery.data?.enrolled === true,
  });

  const isEnrolled = enrollmentQuery.data?.enrolled === true;

  /** Lessons flattened in curriculum order, for navigation + resume. */
  const orderedLessons = useMemo(() => {
    const lessons: CourseProgressLesson[] = [];
    for (const section of curriculumQuery.data?.sections ?? []) {
      for (const lesson of section.lessons) {
        lessons.push({
          lessonId: lesson.id,
          sectionId: section.id,
          title: lesson.title,
          type: lesson.type,
          durationSeconds: lesson.durationSeconds,
          order: lesson.order,
          status: 'not_started',
          lastPositionSeconds: 0,
        });
      }
    }
    return lessons;
  }, [curriculumQuery.data]);

  /** The lesson to show: the URL one, else the first incomplete, else the first. */
  const currentLessonId = useMemo(() => {
    if (lessonId !== undefined) {
      return lessonId;
    }
    const progressLessons = progressQuery.data?.lessons ?? [];
    const firstIncomplete = progressLessons.find((lesson) => lesson.status !== 'completed');
    if (firstIncomplete !== undefined) {
      return firstIncomplete.lessonId;
    }
    return orderedLessons[0]?.lessonId;
  }, [lessonId, progressQuery.data, orderedLessons]);

  const currentProgress = progressQuery.data?.lessons.find(
    (lesson) => lesson.lessonId === currentLessonId,
  );

  const contentQuery = useQuery({
    queryKey: ['courses', 'content', courseId, currentLessonId],
    queryFn: () => getLessonContent(courseId as string, currentLessonId as string),
    retry: false,
    enabled: isEnrolled && currentLessonId !== undefined,
  });

  const lesson = contentQuery.data?.lesson;
  const isCompleted = currentProgress?.status === 'completed';

  const completeMutation = useMutation({
    mutationFn: () =>
      updateLessonProgress(courseId as string, currentLessonId as string, {
        status: 'completed',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['courses', 'progress', courseId] });
      void queryClient.invalidateQueries({ queryKey: ['enrollments', 'my'] });
      void queryClient.invalidateQueries({ queryKey: ['courses', 'enrollment', courseId] });
    },
  });

  const enrollMutation = useMutation({
    mutationFn: () => enrollInCourse(courseId as string),
    onSuccess: () => {
      setIsEnrollError(null);
      void queryClient.invalidateQueries({ queryKey: ['courses', 'enrollment', courseId] });
      void queryClient.invalidateQueries({ queryKey: ['enrollments', 'my'] });
    },
    onError: (error: ApiError) => {
      setIsEnrollError(error.message);
    },
  });

  /** Marks the lesson in progress on first view (so resume works later). */
  const startedRef = useRef<string | null>(null);
  useEffect(() => {
    if (
      currentLessonId === undefined ||
      !isEnrolled ||
      currentProgress === undefined ||
      currentProgress.status !== 'not_started' ||
      startedRef.current === currentLessonId
    ) {
      return;
    }
    startedRef.current = currentLessonId;
    void updateLessonProgress(courseId as string, currentLessonId, {
      status: 'in_progress',
    }).then(() => {
      void queryClient.invalidateQueries({ queryKey: ['courses', 'progress', courseId] });
    });
  }, [currentLessonId, isEnrolled, currentProgress, courseId, queryClient]);

  /** Saves the playback position, throttled to changes of 5+ seconds. */
  const handlePositionChange = useCallback(
    (positionSeconds: number) => {
      if (currentLessonId === undefined || !isEnrolled) {
        return;
      }
      if (Math.abs(positionSeconds - lastSavedPositionRef.current) < 5) {
        return;
      }
      lastSavedPositionRef.current = positionSeconds;
      void updateLessonProgress(courseId as string, currentLessonId, {
        lastPositionSeconds: positionSeconds,
      });
    },
    [currentLessonId, isEnrolled, courseId],
  );

  const currentIndex = orderedLessons.findIndex(
    (orderedLesson) => orderedLesson.lessonId === currentLessonId,
  );
  const previousLesson =
    currentIndex > 0 ? orderedLessons[currentIndex - 1] : undefined;
  const nextLesson =
    currentIndex >= 0 && currentIndex < orderedLessons.length - 1
      ? orderedLessons[currentIndex + 1]
      : undefined;

  const goToLesson = (targetLessonId: string): void => {
    navigate(`/courses/${courseId}/learn/${targetLessonId}`);
  };

  if (courseQuery.isPending || enrollmentQuery.isPending) {
    return (
      <div className="space-y-4" aria-label="Loading lesson">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="aspect-video w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (courseQuery.isError || courseQuery.data === undefined) {
    return (
      <EmptyState
        icon={SearchX}
        title="Course not found"
        description="This course does not exist or is not published yet."
        action={
          <Link to="/courses" className={buttonVariants()}>
            Back to courses
          </Link>
        }
      />
    );
  }

  const course = courseQuery.data.course;

  if (!isEnrolled) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">{course.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Enroll to access the lessons of this course.
          </p>
        </div>
        <Card>
          <CardContent className="flex flex-col items-start gap-4 py-6">
            <Lock className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {course.isFree
                ? 'This course is free — enroll now to start learning.'
                : 'Paid enrollment is not available yet — payments arrive in a later sprint, so this course cannot be enrolled in for now.'}
            </p>
            {course.isFree ? (
              <Button
                onClick={() => enrollMutation.mutate()}
                disabled={enrollMutation.isPending}
              >
                {enrollMutation.isPending ? 'Enrolling…' : 'Enroll now — free'}
              </Button>
            ) : null}
            {isEnrollError !== null ? (
              <p className="text-sm text-destructive" role="alert">
                {isEnrollError}
              </p>
            ) : null}
            <Link to={`/courses/${course.id}`} className={buttonVariants({ variant: 'outline' })}>
              Back to course
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentLessonId === undefined || orderedLessons.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        title="No lessons yet"
        description="This course has no lessons to play yet."
        action={
          <Link to={`/courses/${course.id}`} className={buttonVariants()}>
            Back to course
          </Link>
        }
      />
    );
  }

  const progressPercentage = progressQuery.data?.progressPercentage ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`/courses/${course.id}`}
          className="text-sm font-medium text-primary hover:underline"
        >
          ← {course.title}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h2 className="font-display text-2xl font-bold tracking-tight">
            {lesson?.title ?? currentProgress?.title ?? 'Lesson'}
          </h2>
          {lesson !== undefined ? (
            <Badge variant="secondary">{LESSON_TYPE_LABELS[lesson.type]}</Badge>
          ) : null}
          {isCompleted ? (
            <Badge variant="success">Completed</Badge>
          ) : null}
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {progressQuery.data?.completedLessons ?? 0} of{' '}
          {progressQuery.data?.totalLessons ?? orderedLessons.length} lessons completed ·{' '}
          {progressPercentage}%
        </p>
        <div
          className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progressPercentage}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${progressPercentage}% complete`}
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${progressPercentage}%` }}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {contentQuery.isPending ? (
            <Skeleton className="aspect-video w-full" />
          ) : contentQuery.isError || lesson === undefined ? (
            <EmptyState
              icon={SearchX}
              title="Lesson content unavailable"
              description="This lesson could not be loaded. It may have been removed."
            />
          ) : lesson.type === 'video' ? (
            <LessonVideoPlayer
              lesson={lesson}
              initialPositionSeconds={currentProgress?.lastPositionSeconds ?? 0}
              onPositionChange={handlePositionChange}
            />
          ) : lesson.type === 'text' ? (
            <Card>
              <CardContent className="py-6">
                <LessonText content={lesson.content ?? ''} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="flex flex-col items-start gap-3 py-6">
                <p className="text-sm text-muted-foreground">
                  {lesson.description ?? 'This lesson links to an external resource.'}
                </p>
                <a
                  href={lesson.content}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants()}
                >
                  <ExternalLink className="mr-2 size-4" aria-hidden="true" />
                  Open {LESSON_TYPE_LABELS[lesson.type].toLowerCase()}
                </a>
                <span className="break-all text-xs text-muted-foreground">{lesson.content}</span>
              </CardContent>
            </Card>
          )}

          {lesson !== undefined ? (
            <LessonSummaryCard courseId={courseId as string} lesson={lesson} />
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              variant="outline"
              disabled={previousLesson === undefined}
              onClick={() => {
                if (previousLesson !== undefined) {
                  goToLesson(previousLesson.lessonId);
                }
              }}
            >
              <ChevronLeft className="mr-2 size-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              onClick={() => completeMutation.mutate()}
              disabled={isCompleted || completeMutation.isPending}
            >
              <CheckCircle2 className="mr-2 size-4" aria-hidden="true" />
              {isCompleted
                ? 'Completed'
                : completeMutation.isPending
                  ? 'Saving…'
                  : 'Mark as complete'}
            </Button>
            <Button
              variant="outline"
              disabled={nextLesson === undefined}
              onClick={() => {
                if (nextLesson !== undefined) {
                  goToLesson(nextLesson.lessonId);
                }
              }}
            >
              Next
              <ChevronRight className="ml-2 size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle>Course content</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {(curriculumQuery.data?.sections ?? []).map((section) => (
                <div key={section.id}>
                  <h3 className="text-sm font-semibold">{section.title}</h3>
                  <ul className="mt-2 space-y-1">
                    {section.lessons.map((sectionLesson) => {
                      const lessonProgress = progressQuery.data?.lessons.find(
                        (progressLesson) => progressLesson.lessonId === sectionLesson.id,
                      );
                      const isCurrent = sectionLesson.id === currentLessonId;
                      const LessonIcon = LESSON_TYPE_ICONS[sectionLesson.type];
                      return (
                        <li key={sectionLesson.id}>
                          <button
                            type="button"
                            onClick={() => goToLesson(sectionLesson.id)}
                            aria-current={isCurrent ? 'true' : undefined}
                            className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted ${
                              isCurrent ? 'bg-muted font-semibold' : ''
                            }`}
                          >
                            {lessonProgress?.status === 'completed' ? (
                              <CheckCircle2
                                className="size-4 shrink-0 text-teal-500"
                                aria-hidden="true"
                              />
                            ) : (
                              <LessonIcon
                                className="size-4 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                            )}
                            <span className="min-w-0 flex-1 truncate">{sectionLesson.title}</span>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {formatDuration(sectionLesson.durationSeconds)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
