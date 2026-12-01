import { Bookmark, NotebookPen, Trash2 } from 'lucide-react';
import type { ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  deleteLessonNote,
  listMyBookmarks,
  listMyNotes,
  removeBookmark,
} from '@/services/notes.service';

/** Formats a timestamp as "23 November 2026". */
function formatSavedDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * My notes & bookmarks — the student's own private lesson notes and
 * bookmarked lessons. Nothing here is shared with anyone else.
 */
export function NotesPage(): ReactElement {
  const queryClient = useQueryClient();
  const notesQuery = useQuery({
    queryKey: ['notes', 'my'],
    queryFn: () => listMyNotes(),
    retry: false,
  });
  const bookmarksQuery = useQuery({
    queryKey: ['bookmarks', 'my'],
    queryFn: () => listMyBookmarks(),
    retry: false,
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (noteId: string) => deleteLessonNote(noteId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notes', 'my'] });
    },
  });

  const removeBookmarkMutation = useMutation({
    mutationFn: (lessonId: string) => removeBookmark(lessonId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['bookmarks', 'my'] });
    },
  });

  if (notesQuery.isPending || bookmarksQuery.isPending) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">My Notes & Bookmarks</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your private lesson notes and bookmarked lessons.
          </p>
        </div>
        <div className="space-y-3" aria-label="Loading notes">
          {[0, 1].map((skeletonIndex) => (
            <Skeleton key={skeletonIndex} className="h-24 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (
    notesQuery.isError ||
    notesQuery.data === undefined ||
    bookmarksQuery.isError ||
    bookmarksQuery.data === undefined
  ) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">My Notes & Bookmarks</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your private lesson notes and bookmarked lessons.
          </p>
        </div>
        <EmptyState
          icon={NotebookPen}
          title="Could not load your notes"
          description="Something went wrong while loading your notes and bookmarks. Please try again."
          action={
            <Button
              onClick={() => {
                void notesQuery.refetch();
                void bookmarksQuery.refetch();
              }}
            >
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  const notes = notesQuery.data.notes;
  const bookmarks = bookmarksQuery.data.bookmarks;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">My Notes & Bookmarks</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your private lesson notes and bookmarked lessons.
        </p>
      </div>

      <section className="space-y-3" aria-label="My notes">
        <h3 className="font-display text-lg font-semibold">Notes</h3>
        {notes.length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title="No notes yet"
            description="Write a note on any lesson while you learn — it appears here, private to you."
          />
        ) : (
          notes.map((note) => (
            <Card key={note.id}>
              <CardContent className="flex items-start justify-between gap-3 pt-4">
                <div className="min-w-0">
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{note.content}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {note.lessonTitle !== undefined ? `${note.lessonTitle} · ` : ''}Saved{' '}
                    {formatSavedDate(note.updatedAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={deleteNoteMutation.isPending}
                  onClick={() => {
                    deleteNoteMutation.mutate(note.id);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span className="sr-only">Delete note</span>
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </section>

      <section className="space-y-3" aria-label="My bookmarks">
        <h3 className="font-display text-lg font-semibold">Bookmarks</h3>
        {bookmarks.length === 0 ? (
          <EmptyState
            icon={Bookmark}
            title="No bookmarks yet"
            description="Bookmark lessons you want to come back to — they appear here."
          />
        ) : (
          bookmarks.map((bookmark) => (
            <Card key={bookmark.id}>
              <CardContent className="flex items-center justify-between gap-3 pt-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {bookmark.lessonTitle ?? `Lesson ${bookmark.lessonId}`}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Bookmarked {formatSavedDate(bookmark.createdAt)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={removeBookmarkMutation.isPending}
                  onClick={() => {
                    removeBookmarkMutation.mutate(bookmark.lessonId);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span className="sr-only">Remove bookmark</span>
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
