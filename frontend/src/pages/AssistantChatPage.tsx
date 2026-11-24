import { useState, type ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bot, GraduationCap, Send, Sparkles, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api-client';
import { chatWithAssistant } from '@/services/ai.service';
import { listMyEnrollments } from '@/services/enrollment.service';
import type { AssistantSource } from '@/types/api';

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  sources?: AssistantSource[];
  grounded?: boolean;
}

let messageCounter = 0;

function nextMessageId(): number {
  messageCounter += 1;
  return messageCounter;
}

/**
 * Learning assistant (Sprint 6): the student asks questions about their
 * enrolled courses and the AI answers from the real course material
 * only. Every answer lists the lessons it was grounded in; ungrounded
 * answers are flagged, and the page reminds the student that AI can
 * make mistakes. The backend enforces enrollment and the student role —
 * the page has no role restriction of its own.
 */
export function AssistantChatPage(): ReactElement {
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', 'my'],
    queryFn: () => listMyEnrollments({ limit: 50 }),
    retry: false,
  });

  const enrollments = enrollmentsQuery.data?.enrollments ?? [];

  async function sendQuestion(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const trimmedQuestion = question.trim();
    if (trimmedQuestion === '' || isSending) {
      return;
    }
    const userMessage: ChatMessage = {
      id: nextMessageId(),
      role: 'user',
      text: trimmedQuestion,
    };
    setMessages((current) => [...current, userMessage]);
    setQuestion('');
    setChatError(null);
    setIsSending(true);
    try {
      const response = await chatWithAssistant(
        trimmedQuestion,
        selectedCourseId === '' ? undefined : selectedCourseId,
      );
      const assistantMessage: ChatMessage = {
        id: nextMessageId(),
        role: 'assistant',
        text: response.chat.answer,
        sources: response.chat.sources,
        grounded: response.chat.grounded,
      };
      setMessages((current) => [...current, assistantMessage]);
    } catch (error) {
      setChatError(
        error instanceof ApiError ? error.message : 'The assistant could not answer right now',
      );
    } finally {
      setIsSending(false);
    }
  }

  if (enrollmentsQuery.isPending) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (enrollments.length === 0) {
    return (
      <EmptyState
        icon={GraduationCap}
        title="Enroll in a course first"
        description="The learning assistant only answers about courses you are enrolled in. Browse the catalog and enroll in a free course to start asking questions."
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold tracking-tight">
          <Sparkles className="size-6 text-primary" aria-hidden="true" />
          AI Assistant
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Ask questions about your enrolled courses — answers come from the real course
          material, with the lessons they were based on listed underneath.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          AI can make mistakes — check the lesson material when an answer matters.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ask a question</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void sendQuestion(event)} className="space-y-3" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="assistant-course" className="text-sm font-medium">
                Course (optional — leave empty to ask across all your courses)
              </label>
              <select
                id="assistant-course"
                className="flex h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={selectedCourseId}
                onChange={(event) => setSelectedCourseId(event.target.value)}
              >
                <option value="">All my courses</option>
                {enrollments.map((enrollment) => (
                  <option key={enrollment.course.id} value={enrollment.course.id}>
                    {enrollment.course.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                className="h-10 flex-1 rounded-md border bg-background px-3 text-sm"
                value={question}
                placeholder="What do you want to know?"
                aria-label="Your question"
                onChange={(event) => setQuestion(event.target.value)}
              />
              <Button type="submit" disabled={isSending || question.trim() === ''}>
                <Send className="size-4" aria-hidden="true" />
                {isSending ? 'Asking…' : 'Ask'}
              </Button>
            </div>
            {chatError !== null ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {chatError}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>

      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No questions yet — try “What is this course about?” or ask about a specific lesson.
        </p>
      ) : (
        <ol className="space-y-4" aria-label="Conversation">
          {messages.map((message) => (
            <li
              key={message.id}
              className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : ''}`}
            >
              {message.role === 'assistant' ? (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Bot className="size-4" aria-hidden="true" />
                </span>
              ) : null}
              <div
                className={`max-w-[85%] rounded-lg px-4 py-3 text-sm leading-relaxed ${
                  message.role === 'user' ? 'bg-primary text-primary-foreground' : 'border bg-card'
                }`}
              >
                <p>{message.text}</p>
                {message.role === 'assistant' && message.sources !== undefined ? (
                  <div className="mt-3 border-t pt-2">
                    {message.grounded === false ? (
                      <Badge variant="secondary" className="mb-2">
                        Ungrounded — not from your course material
                      </Badge>
                    ) : null}
                    {message.sources.length > 0 ? (
                      <>
                        <p className="text-xs font-medium text-muted-foreground">Sources:</p>
                        <ul className="mt-1 list-inside list-disc text-xs text-muted-foreground">
                          {message.sources.map((source) => (
                            <li key={source.lessonId}>
                              {source.lessonTitle} — {source.courseTitle}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No lesson sources — this answer was not grounded in your course material.
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
              {message.role === 'user' ? (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <User className="size-4" aria-hidden="true" />
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
