import { useState, type ReactElement } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { formatDuration } from '@/components/courses/CourseCard';
import { Button, buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { lessonFormSchema, sectionFormSchema, type LessonFormValues, type SectionFormValues } from '@/schemas/course';
import {
  createLesson,
  createSection,
  deleteLesson,
  deleteSection,
  getCourse,
  getCourseCurriculum,
  reorderLessons,
  reorderSections,
  updateLesson,
  updateSection,
} from '@/services/course.service';
import type { CurriculumSection, Lesson } from '@/types/api';

const LESSON_TYPE_LABELS: Record<Lesson['type'], string> = {
  video: 'Video',
  text: 'Reading',
  resource: 'Resource',
  external: 'External link',
};

function sectionDragId(sectionId: string): string {
  return `section:${sectionId}`;
}

function lessonDragId(lessonId: string): string {
  return `lesson:${lessonId}`;
}

function sectionIdFromDragId(dragId: string): string {
  return dragId.replace('section:', '');
}

function lessonIdFromDragId(dragId: string): string {
  return dragId.replace('lesson:', '');
}

/** Inline lesson form used for both creating and editing a lesson. */
function LessonForm({
  sectionId,
  lessonId,
  initialValues,
  onDone,
}: {
  sectionId: string;
  /** When set, the form edits this lesson; otherwise it creates a new one. */
  lessonId?: string;
  initialValues?: LessonFormValues;
  onDone: () => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const { courseId } = useParams<{ courseId: string }>();
  const form = useForm<LessonFormValues>({
    resolver: zodResolver(lessonFormSchema),
    defaultValues: initialValues ?? {
      title: '',
      description: '',
      type: 'text',
      content: '',
      durationSeconds: 0,
    },
  });
  const selectedType = form.watch('type');

  const saveMutation = useMutation({
    mutationFn: async (values: LessonFormValues) => {
      if (lessonId === undefined) {
        return createLesson(sectionId, values);
      }
      return updateLesson(lessonId, values);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['courses', 'curriculum', courseId] });
      await queryClient.invalidateQueries({ queryKey: ['courses', 'detail', courseId] });
      onDone();
    },
  });

  const onSubmit = (values: LessonFormValues): void => {
    saveMutation.mutate(values);
  };

  const contentLabel =
    selectedType === 'text'
      ? 'Lesson text'
      : selectedType === 'video'
        ? 'Video URL (YouTube or Vimeo)'
        : 'Content URL (https)';

  return (
    <form
      onSubmit={(event) => void form.handleSubmit(onSubmit)(event)}
      className="space-y-3 rounded-lg border bg-muted/30 p-3"
      noValidate
    >
      <FormField
        label="Lesson title"
        {...form.register('title')}
        error={form.formState.errors.title?.message}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="lesson-type" className="text-sm font-medium leading-none">
            Type
          </label>
          <select
            id="lesson-type"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            {...form.register('type')}
          >
            <option value="text">Reading</option>
            <option value="video">Video</option>
            <option value="resource">Resource</option>
            <option value="external">External link</option>
          </select>
        </div>
        <FormField
          label="Duration (seconds)"
          type="number"
          min={0}
          {...form.register('durationSeconds', { valueAsNumber: true })}
          error={form.formState.errors.durationSeconds?.message}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="lesson-content" className="text-sm font-medium leading-none">
          {contentLabel}
        </label>
        {selectedType === 'text' ? (
          <textarea
            id="lesson-content"
            rows={4}
            className="flex min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            {...form.register('content')}
            aria-invalid={form.formState.errors.content !== undefined}
          />
        ) : (
          <input
            id="lesson-content"
            type="url"
            placeholder="https://"
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            {...form.register('content')}
            aria-invalid={form.formState.errors.content !== undefined}
          />
        )}
        {form.formState.errors.content?.message !== undefined ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            {form.formState.errors.content.message}
          </p>
        ) : null}
      </div>
      {saveMutation.error instanceof ApiError ? (
        <p role="alert" className="text-sm text-destructive">
          {saveMutation.error.message}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saveMutation.isPending}>
          {saveMutation.isPending ? 'Saving…' : lessonId === undefined ? 'Add lesson' : 'Save lesson'}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** One draggable lesson row inside a section. */
function LessonRow({
  lesson,
  onEdit,
  onDelete,
}: {
  lesson: Lesson;
  onEdit: (lesson: Lesson) => void;
  onDelete: (lesson: Lesson) => void;
}): ReactElement {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: lessonDragId(lesson.id),
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 px-3 py-2.5 text-sm ${isDragging ? 'bg-muted opacity-70' : ''}`}
    >
      <button
        type="button"
        className="cursor-grab touch-none text-muted-foreground hover:text-foreground"
        aria-label={`Drag to reorder lesson ${lesson.title}`}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
      <span className="flex-1">
        {lesson.title}
        <span className="ml-2 text-xs text-muted-foreground">
          {LESSON_TYPE_LABELS[lesson.type]} · {formatDuration(lesson.durationSeconds)}
        </span>
      </span>
      <Button variant="ghost" size="icon" onClick={() => onEdit(lesson)} aria-label={`Edit lesson ${lesson.title}`}>
        <Pencil className="size-4" aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => onDelete(lesson)}
        aria-label={`Delete lesson ${lesson.title}`}
      >
        <Trash2 className="size-4 text-destructive" aria-hidden="true" />
      </Button>
    </li>
  );
}

/** One draggable section card with its lessons. */
function SectionCard({
  section,
  onRename,
  onDelete,
  onEditLesson,
  onDeleteLesson,
}: {
  section: CurriculumSection;
  onRename: (section: CurriculumSection) => void;
  onDelete: (section: CurriculumSection) => void;
  onEditLesson: (lesson: Lesson) => void;
  onDeleteLesson: (lesson: Lesson) => void;
}): ReactElement {
  const [showLessonForm, setShowLessonForm] = useState(false);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: sectionDragId(section.id),
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`rounded-xl border bg-card ${isDragging ? 'opacity-70 shadow-lg' : 'shadow-sm'}`}
    >
      <div className="flex items-center gap-2 border-b px-3 py-3">
        <button
          type="button"
          className="cursor-grab touch-none text-muted-foreground hover:text-foreground"
          aria-label={`Drag to reorder section ${section.title}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-5" aria-hidden="true" />
        </button>
        <h3 className="flex-1 font-semibold">{section.title}</h3>
        <span className="text-xs text-muted-foreground">
          {section.lessonCount} {section.lessonCount === 1 ? 'lesson' : 'lessons'} ·{' '}
          {formatDuration(section.totalDurationSeconds)}
        </span>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onRename(section)}
          aria-label={`Rename section ${section.title}`}
        >
          <Pencil className="size-4" aria-hidden="true" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onDelete(section)}
          aria-label={`Delete section ${section.title}`}
        >
          <Trash2 className="size-4 text-destructive" aria-hidden="true" />
        </Button>
      </div>

      <SortableContext
        items={section.lessons.map((lesson) => lessonDragId(lesson.id))}
        strategy={verticalListSortingStrategy}
      >
        <ul className="divide-y">
          {section.lessons.map((lesson) => (
            <LessonRow
              key={lesson.id}
              lesson={lesson}
              onEdit={onEditLesson}
              onDelete={onDeleteLesson}
            />
          ))}
        </ul>
      </SortableContext>

      <div className="border-t px-3 py-3">
        {showLessonForm ? (
          <LessonForm sectionId={section.id} onDone={() => setShowLessonForm(false)} />
        ) : (
          <Button variant="outline" size="sm" onClick={() => setShowLessonForm(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Add lesson
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Curriculum builder: sections + lessons CRUD with drag-and-drop reorder
 * (sections and lessons, within their own container). Order is persisted
 * through the reorder endpoints after every drop.
 */
export function CurriculumBuilderPage(): ReactElement {
  const { courseId } = useParams<{ courseId: string }>();
  const queryClient = useQueryClient();
  const [showSectionForm, setShowSectionForm] = useState(false);
  const [renamingSection, setRenamingSection] = useState<CurriculumSection | null>(null);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [deletingSection, setDeletingSection] = useState<CurriculumSection | null>(null);
  const [deletingLesson, setDeletingLesson] = useState<Lesson | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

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

  const sectionForm = useForm<SectionFormValues>({
    resolver: zodResolver(sectionFormSchema),
    defaultValues: { title: '' },
  });

  const renameForm = useForm<SectionFormValues>({
    resolver: zodResolver(sectionFormSchema),
    defaultValues: { title: '' },
  });

  const invalidateCurriculum = async (): Promise<void> => {
    await queryClient.invalidateQueries({ queryKey: ['courses', 'curriculum', courseId] });
    await queryClient.invalidateQueries({ queryKey: ['courses', 'detail', courseId] });
  };

  const createSectionMutation = useMutation({
    mutationFn: (values: SectionFormValues) => createSection(courseId as string, values),
    onSuccess: async () => {
      sectionForm.reset();
      setShowSectionForm(false);
      await invalidateCurriculum();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not create the section');
    },
  });

  const renameSectionMutation = useMutation({
    mutationFn: (values: SectionFormValues) =>
      updateSection(renamingSection?.id as string, values),
    onSuccess: async () => {
      setRenamingSection(null);
      await invalidateCurriculum();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not rename the section');
    },
  });

  const deleteSectionMutation = useMutation({
    mutationFn: (sectionId: string) => deleteSection(sectionId),
    onSuccess: async () => {
      setDeletingSection(null);
      await invalidateCurriculum();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not delete the section');
    },
  });

  const deleteLessonMutation = useMutation({
    mutationFn: (lessonId: string) => deleteLesson(lessonId),
    onSuccess: async () => {
      setDeletingLesson(null);
      await invalidateCurriculum();
    },
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not delete the lesson');
    },
  });

  const reorderSectionsMutation = useMutation({
    mutationFn: (sectionIds: string[]) => reorderSections(courseId as string, sectionIds),
    onSuccess: async () => invalidateCurriculum(),
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not save the new order');
    },
  });

  const reorderLessonsMutation = useMutation({
    mutationFn: (input: { sectionId: string; lessonIds: string[] }) =>
      reorderLessons(input.sectionId, input.lessonIds),
    onSuccess: async () => invalidateCurriculum(),
    onError: (error: unknown) => {
      setActionError(error instanceof ApiError ? error.message : 'Could not save the new order');
    },
  });

  const sections = curriculumQuery.data?.sections ?? [];
  const course = courseQuery.data?.course;

  const onDragEnd = (event: DragEndEvent): void => {
    const { active, over } = event;
    if (over === null || active.id === over.id) {
      return;
    }
    const activeId = String(active.id);
    const overId = String(over.id);

    if (activeId.startsWith('section:') && overId.startsWith('section:')) {
      const oldIndex = sections.findIndex(
        (section) => section.id === sectionIdFromDragId(activeId),
      );
      const newIndex = sections.findIndex(
        (section) => section.id === sectionIdFromDragId(overId),
      );
      if (oldIndex === -1 || newIndex === -1) {
        return;
      }
      const reordered = arrayMove(sections, oldIndex, newIndex);
      reorderSectionsMutation.mutate(reordered.map((section) => section.id));
      return;
    }

    if (activeId.startsWith('lesson:') && overId.startsWith('lesson:')) {
      const activeLessonId = lessonIdFromDragId(activeId);
      const overLessonId = lessonIdFromDragId(overId);
      const owningSection = sections.find((section) =>
        section.lessons.some((lesson) => lesson.id === activeLessonId),
      );
      if (owningSection === undefined) {
        return;
      }
      const oldIndex = owningSection.lessons.findIndex((lesson) => lesson.id === activeLessonId);
      const newIndex = owningSection.lessons.findIndex((lesson) => lesson.id === overLessonId);
      if (oldIndex === -1 || newIndex === -1) {
        return;
      }
      const reorderedLessons = arrayMove(owningSection.lessons, oldIndex, newIndex);
      reorderLessonsMutation.mutate({
        sectionId: owningSection.id,
        lessonIds: reorderedLessons.map((lesson) => lesson.id),
      });
    }
  };

  if (courseQuery.isPending || curriculumQuery.isPending) {
    return (
      <div className="space-y-4" aria-label="Loading curriculum">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (courseQuery.isError || course === undefined) {
    return (
      <EmptyState
        icon={Plus}
        title="Course not found"
        description="This course does not exist or you do not have permission to edit its curriculum."
        action={
          <Link to="/my-courses" className={buttonVariants()}>
            Back to My Courses
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Curriculum builder</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {course.title} — drag sections and lessons to reorder them. Order is saved
          automatically after each drop.
        </p>
        <Link to={`/courses/${course.id}`} className={buttonVariants({ variant: 'outline', className: 'mt-3' })}>
          View public course page
        </Link>
      </div>

      {actionError !== null ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {actionError}
        </p>
      ) : null}

      {editingLesson !== null ? (
        <div className="rounded-xl border bg-card p-4 shadow-sm">
          <h3 className="mb-3 font-semibold">Edit lesson: {editingLesson.title}</h3>
          <LessonForm
            sectionId={
              sections.find((section) =>
                section.lessons.some((lesson) => lesson.id === editingLesson.id),
              )?.id ?? ''
            }
            lessonId={editingLesson.id}
            initialValues={{
              title: editingLesson.title,
              description: editingLesson.description ?? '',
              type: editingLesson.type,
              content: editingLesson.content ?? '',
              durationSeconds: editingLesson.durationSeconds,
            }}
            onDone={() => setEditingLesson(null)}
          />
        </div>
      ) : null}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext
          items={sections.map((section) => sectionDragId(section.id))}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-4">
            {sections.map((section) => (
              <SectionCard
                key={section.id}
                section={section}
                onRename={(sectionToRename) => {
                  setRenamingSection(sectionToRename);
                  renameForm.reset({ title: sectionToRename.title });
                }}
                onDelete={setDeletingSection}
                onEditLesson={setEditingLesson}
                onDeleteLesson={setDeletingLesson}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      {sections.length === 0 ? (
        <EmptyState
          icon={Plus}
          title="No sections yet"
          description="Add your first section, then add lessons to it."
        />
      ) : null}

      {renamingSection !== null ? (
        <form
          onSubmit={(event) => void renameForm.handleSubmit((values) => renameSectionMutation.mutate(values))(event)}
          className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4 shadow-sm"
          noValidate
        >
          <div className="flex-1">
            <FormField
              label={`Rename section "${renamingSection.title}"`}
              {...renameForm.register('title')}
              error={renameForm.formState.errors.title?.message}
            />
          </div>
          <Button type="submit" disabled={renameSectionMutation.isPending}>
            {renameSectionMutation.isPending ? 'Saving…' : 'Save name'}
          </Button>
          <Button type="button" variant="outline" onClick={() => setRenamingSection(null)}>
            Cancel
          </Button>
        </form>
      ) : null}

      {showSectionForm ? (
        <form
          onSubmit={(event) => void sectionForm.handleSubmit((values) => createSectionMutation.mutate(values))(event)}
          className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4 shadow-sm"
          noValidate
        >
          <div className="flex-1">
            <FormField
              label="New section title"
              placeholder="e.g. Getting Started"
              {...sectionForm.register('title')}
              error={sectionForm.formState.errors.title?.message}
            />
          </div>
          <Button type="submit" disabled={createSectionMutation.isPending}>
            {createSectionMutation.isPending ? 'Adding…' : 'Add section'}
          </Button>
          <Button type="button" variant="outline" onClick={() => setShowSectionForm(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <Button onClick={() => setShowSectionForm(true)}>
          <Plus className="size-4" aria-hidden="true" />
          Add section
        </Button>
      )}

      <ConfirmDialog
        open={deletingSection !== null}
        title="Delete section"
        description={
          deletingSection === null
            ? ''
            : `"${deletingSection.title}" and all of its lessons will be permanently deleted. This cannot be undone.`
        }
        confirmLabel="Delete section"
        destructive
        isPending={deleteSectionMutation.isPending}
        onConfirm={() => {
          if (deletingSection !== null) {
            deleteSectionMutation.mutate(deletingSection.id);
          }
        }}
        onCancel={() => setDeletingSection(null)}
      />

      <ConfirmDialog
        open={deletingLesson !== null}
        title="Delete lesson"
        description={
          deletingLesson === null
            ? ''
            : `"${deletingLesson.title}" will be permanently deleted. This cannot be undone.`
        }
        confirmLabel="Delete lesson"
        destructive
        isPending={deleteLessonMutation.isPending}
        onConfirm={() => {
          if (deletingLesson !== null) {
            deleteLessonMutation.mutate(deletingLesson.id);
          }
        }}
        onCancel={() => setDeletingLesson(null)}
      />
    </div>
  );
}
