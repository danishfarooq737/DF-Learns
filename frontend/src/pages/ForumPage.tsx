import { Lock, MessageSquare, Plus, Reply, Trash2, Unlock } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import {
  createCourseThread,
  createThreadPost,
  deleteCourseThread,
  deleteThreadPost,
  getCourseThread,
  listCourseThreads,
  setThreadLocked,
} from '@/services/forum.service';
import type { ForumPost, ForumThread } from '@/types/api';

/** Formats a timestamp as "23 November 2026, 14:05". */
function formatPostedAt(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ThreadPostCard({
  post,
  courseId,
  threadId,
  canDelete,
  onReply,
}: {
  post: ForumPost;
  courseId: string;
  threadId: string;
  canDelete: boolean;
  onReply: (post: ForumPost) => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteMutation = useMutation({
    mutationFn: () => deleteThreadPost(courseId, threadId, post.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['forum', 'thread', courseId, threadId] });
      void queryClient.invalidateQueries({ queryKey: ['forum', 'threads', courseId] });
    },
    onError: () => {
      setDeleteError('The post could not be deleted. Please try again.');
    },
  });

  return (
    <Card>
      <CardContent className="space-y-2 pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">{post.author.name}</p>
          <p className="text-xs text-muted-foreground">{formatPostedAt(post.createdAt)}</p>
        </div>
        <p className="text-sm leading-relaxed whitespace-pre-wrap">{post.body}</p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              onReply(post);
            }}
          >
            <Reply className="mr-2 size-4" aria-hidden="true" />
            Reply
          </Button>
          {canDelete ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={deleteMutation.isPending}
              onClick={() => {
                deleteMutation.mutate();
              }}
            >
              <Trash2 className="mr-2 size-4" aria-hidden="true" />
              Delete
            </Button>
          ) : null}
        </div>
        {deleteError !== null ? (
          <p className="text-sm text-destructive" role="alert">
            {deleteError}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function ThreadDetail({
  thread,
  courseId,
  onBack,
}: {
  thread: ForumThread;
  courseId: string;
  onBack: () => void;
}): ReactElement {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [postBody, setPostBody] = useState('');
  const [replyTarget, setReplyTarget] = useState<ForumPost | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [lockError, setLockError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['forum', 'thread', courseId, thread.id],
    queryFn: () => getCourseThread(courseId, thread.id),
    retry: false,
  });

  const postMutation = useMutation({
    mutationFn: () =>
      createThreadPost(courseId, thread.id, {
        body: postBody,
        ...(replyTarget === null ? {} : { parentPostId: replyTarget.id }),
      }),
    onSuccess: () => {
      setPostBody('');
      setReplyTarget(null);
      setPostError(null);
      void queryClient.invalidateQueries({ queryKey: ['forum', 'thread', courseId, thread.id] });
      void queryClient.invalidateQueries({ queryKey: ['forum', 'threads', courseId] });
    },
    onError: () => {
      setPostError('The post could not be added. Please try again.');
    },
  });

  const lockMutation = useMutation({
    mutationFn: () => setThreadLocked(courseId, thread.id, !thread.isLocked),
    onSuccess: () => {
      setLockError(null);
      void queryClient.invalidateQueries({ queryKey: ['forum', 'threads', courseId] });
      void queryClient.invalidateQueries({ queryKey: ['forum', 'thread', courseId, thread.id] });
    },
    onError: () => {
      setLockError('The thread lock could not be changed. Please try again.');
    },
  });

  const canModerate = user?.role === 'instructor' || user?.role === 'admin';
  const canDeletePost = (post: ForumPost): boolean =>
    canModerate || post.author.id === user?.id;

  return (
    <div className="space-y-4">
      <Button variant="outline" size="sm" onClick={onBack}>
        Back to threads
      </Button>
      <Card>
        <CardHeader className="space-y-2 pb-2">
          <div className="flex items-center gap-2">
            {thread.isLocked ? (
              <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
            ) : null}
            <CardTitle className="text-lg leading-snug">{thread.title}</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground">
            {thread.author.name} · {formatPostedAt(thread.createdAt)}
            {thread.isLocked ? ' · Locked' : ''}
          </p>
        </CardHeader>
        <CardContent className="space-y-3 pt-2">
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{thread.body}</p>
          {canModerate ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={lockMutation.isPending}
                onClick={() => {
                  lockMutation.mutate();
                }}
              >
                {thread.isLocked ? (
                  <Unlock className="mr-2 size-4" aria-hidden="true" />
                ) : (
                  <Lock className="mr-2 size-4" aria-hidden="true" />
                )}
                {thread.isLocked ? 'Unlock thread' : 'Lock thread'}
              </Button>
            </div>
          ) : null}
          {lockError !== null ? (
            <p className="text-sm text-destructive" role="alert">
              {lockError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {detailQuery.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : detailQuery.isError || detailQuery.data === undefined ? (
        <EmptyState
          icon={MessageSquare}
          title="Could not load this thread"
          description="Something went wrong while loading the thread. Please try again."
        />
      ) : detailQuery.data.posts.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No answers yet"
          description="Be the first to answer this thread."
        />
      ) : (
        <div className="space-y-3">
          {detailQuery.data.posts.map((post) => (
            <ThreadPostCard
              key={post.id}
              post={post}
              courseId={courseId}
              threadId={thread.id}
              canDelete={canDeletePost(post)}
              onReply={(target) => {
                setReplyTarget(target);
              }}
            />
          ))}
        </div>
      )}

      {thread.isLocked ? (
        <p className="text-sm text-muted-foreground">
          This thread is locked — no new posts or replies can be added.
        </p>
      ) : (
        <Card>
          <CardContent className="space-y-3 pt-4">
            {replyTarget !== null ? (
              <p className="text-sm text-muted-foreground">
                Replying to {replyTarget.author.name}{' '}
                <button
                  type="button"
                  className="font-medium text-primary underline"
                  onClick={() => {
                    setReplyTarget(null);
                  }}
                >
                  Cancel reply
                </button>
              </p>
            ) : null}
            <label htmlFor="new-post-body" className="text-sm font-medium leading-none">
              Your answer
            </label>
            <textarea
              id="new-post-body"
              value={postBody}
              onChange={(event) => {
                setPostBody(event.target.value);
              }}
              rows={4}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              placeholder="Write your answer…"
            />
            {postError !== null ? (
              <p className="text-sm text-destructive" role="alert">
                {postError}
              </p>
            ) : null}
            <Button
              disabled={postBody.trim() === '' || postMutation.isPending}
              onClick={() => {
                postMutation.mutate();
              }}
            >
              Post answer
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/**
 * Course forum — per-course threads where students ask and answer.
 * Instructors and admins can lock threads and delete threads or
 * posts; students can delete their own. Locked threads accept no new
 * posts or replies.
 */
export function ForumPage(): ReactElement {
  const { courseId } = useParams<{ courseId: string }>();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedThread, setSelectedThread] = useState<ForumThread | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const threadsQuery = useQuery({
    queryKey: ['forum', 'threads', courseId],
    queryFn: () => listCourseThreads(courseId ?? ''),
    retry: false,
    enabled: courseId !== undefined,
  });

  const createMutation = useMutation({
    mutationFn: () => createCourseThread(courseId ?? '', { title: newTitle, body: newBody }),
    onSuccess: () => {
      setNewTitle('');
      setNewBody('');
      setCreateError(null);
      void queryClient.invalidateQueries({ queryKey: ['forum', 'threads', courseId] });
    },
    onError: () => {
      setCreateError('The thread could not be created. Please try again.');
    },
  });

  const deleteThreadMutation = useMutation({
    mutationFn: (thread: ForumThread) => deleteCourseThread(courseId ?? '', thread.id),
    onSuccess: () => {
      setSelectedThread(null);
      setDeleteError(null);
      void queryClient.invalidateQueries({ queryKey: ['forum', 'threads', courseId] });
    },
    onError: () => {
      setDeleteError('The thread could not be deleted. Please try again.');
    },
  });

  if (courseId === undefined) {
    return (
      <EmptyState
        icon={MessageSquare}
        title="No course selected"
        description="Open a course to see its forum."
      />
    );
  }

  if (selectedThread !== null) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight">Course Forum</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask questions and answer your classmates.
          </p>
        </div>
        <ThreadDetail
          thread={selectedThread}
          courseId={courseId}
          onBack={() => {
            setSelectedThread(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Course Forum</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Ask questions and answer your classmates.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Start a new thread</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <FormField
            label="Title"
            value={newTitle}
            onChange={(event) => {
              setNewTitle(event.target.value);
            }}
            placeholder="What is your question?"
          />
          <div className="space-y-1.5">
            <label htmlFor="new-thread-body" className="text-sm font-medium leading-none">
              Details
            </label>
            <textarea
              id="new-thread-body"
              value={newBody}
              onChange={(event) => {
                setNewBody(event.target.value);
              }}
              rows={4}
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              placeholder="Describe your question in detail…"
            />
          </div>
          {createError !== null ? (
            <p className="text-sm text-destructive" role="alert">
              {createError}
            </p>
          ) : null}
          <Button
            disabled={newTitle.trim() === '' || newBody.trim() === '' || createMutation.isPending}
            onClick={() => {
              createMutation.mutate();
            }}
          >
            <Plus className="mr-2 size-4" aria-hidden="true" />
            Create thread
          </Button>
        </CardContent>
      </Card>

      {threadsQuery.isPending ? (
        <div className="space-y-3" aria-label="Loading threads">
          {[0, 1].map((skeletonIndex) => (
            <Skeleton key={skeletonIndex} className="h-24 w-full" />
          ))}
        </div>
      ) : threadsQuery.isError || threadsQuery.data === undefined ? (
        <EmptyState
          icon={MessageSquare}
          title="Could not load the forum"
          description="Something went wrong while loading the threads. Please try again."
          action={
            <Button
              onClick={() => {
                void threadsQuery.refetch();
              }}
            >
              Try again
            </Button>
          }
        />
      ) : threadsQuery.data.threads.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No threads yet"
          description="No one has started a discussion in this course yet. Start the first thread above."
        />
      ) : (
        <div className="space-y-3">
          {deleteError !== null ? (
            <p className="text-sm text-destructive" role="alert">
              {deleteError}
            </p>
          ) : null}
          {threadsQuery.data.threads.map((thread) => {
            const canDeleteThread =
              thread.author.id === user?.id ||
              user?.role === 'instructor' ||
              user?.role === 'admin';
            return (
              <Card key={thread.id}>
                <CardContent className="flex items-start justify-between gap-3 pt-4">
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      setSelectedThread(thread);
                    }}
                  >
                    <span className="flex items-center gap-2">
                      {thread.isLocked ? (
                        <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      ) : null}
                      <span className="truncate font-semibold">{thread.title}</span>
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">
                      {thread.author.name} · {thread.replyCount}{' '}
                      {thread.replyCount === 1 ? 'reply' : 'replies'}
                      {thread.isLocked ? ' · Locked' : ''}
                    </span>
                  </button>
                  {canDeleteThread ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={deleteThreadMutation.isPending}
                      onClick={() => {
                        deleteThreadMutation.mutate(thread);
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span className="sr-only">Delete thread</span>
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
