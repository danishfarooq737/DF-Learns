import mongoose from 'mongoose';
import { env } from '../../config/env';
import {
  aiNotConfiguredError,
  AppError,
  badRequestError,
  forbiddenError,
  notFoundError,
} from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import { logger } from '../../utils/logger';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import { getAiProvider } from '../../services/ai/aiProviderFactory';
import {
  detectInjectionAttempt,
  isAnswerGrounded,
  type AssistantSource,
} from '../../services/ai/aiGuard';
import type { AiProvider } from '../../services/ai/aiProvider';
import { findCourseById } from '../courses/course.repository';
import type { CourseDocument } from '../courses/course.model';
import { findLessonById } from '../curriculum/lesson.repository';
import { listSectionsForCourse } from '../curriculum/section.repository';
import { listLessonsForSection } from '../curriculum/lesson.repository';
import type { LessonDocument } from '../curriculum/lesson.model';
import {
  findEnrollmentByStudentAndCourse,
  listEnrollmentsForStudent,
} from '../enrollments/enrollment.repository';
import type { EnrollmentDocument } from '../enrollments/enrollment.model';
import { getLessonContent } from '../enrollments/enrollment.service';
import { createQuiz as createQuizRecord } from '../quizzes/quiz.repository';
import { createQuestion as createQuestionRecord } from '../quizzes/question.repository';
import { countQuestionsForQuiz } from '../quizzes/question.repository';
import { toQuizView, type QuizView } from '../quizzes/quiz.model';
import { toQuestionView } from '../quizzes/question.model';
import {
  countRecentUsage,
  findOldestUsageInWindow,
  recordAiUsage,
  summarizeUsageByUser,
  summarizeUsageForAdmin,
} from './aiUsage.repository';
import type { AiFeature, AiUsageSummaryEntry } from './aiUsage.model';
import {
  emptyLessonSummaryView,
  toLessonSummaryView,
  type LessonSummarySource,
  type LessonSummaryView,
} from './lessonSummary.model';
import {
  findSummaryByLesson,
  upsertSummaryForLesson,
} from './lessonSummary.repository';
import type { AssistantChatInput, GenerateQuizInput } from './ai.validators';
import type { CreateQuestionInput } from '../quizzes/quiz.validators';

/** A viewer: the authenticated user, or undefined for anonymous requests. */
export type AiViewer = Pick<AuthenticatedUser, 'id' | 'role'> | undefined;

/** Per-user hourly limits per feature (brief §6F). Documented in docs/api-documentation.md. */
export const AI_RATE_LIMITS: Record<AiFeature, number> = {
  quiz_generation: 10,
  lesson_summary: 30,
  assistant_chat: 20,
};

/** All AI rate-limit windows are one hour. */
const AI_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

/** Grounded context is capped so prompts stay bounded. */
const MAX_CONTEXT_COURSES = 5;
const MAX_CONTEXT_LESSONS_PER_COURSE = 10;
const MAX_LESSON_TEXT_CHARS = 400;
const MAX_CONTEXT_CHARS = 6000;

export interface GeneratedQuizView {
  quiz: QuizView;
  questions: ReturnType<typeof toQuestionView>[];
}

export interface AssistantChatView {
  answer: string;
  sources: AssistantSource[];
  /** False when the answer cites none of the supplied course material. */
  grounded: boolean;
  provider: string;
  model: string;
}

export interface AdminUsageView {
  features: Array<AiUsageSummaryEntry & { uniqueUsers: number }>;
  totalRequests: number;
  totalTokensUsed: number | null;
}

/** Loads a course document or 404s. Invalid ids are 404s, never 500s. */
async function loadCourseOrThrow(courseId: string): Promise<CourseDocument> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null) {
    throw notFoundError('Course');
  }
  return course;
}

/** Loads a lesson document or 404s. */
async function loadLessonOrThrow(lessonId: string): Promise<LessonDocument> {
  const lesson = await findLessonById(assertObjectId(lessonId, 'Lesson'));
  if (lesson === null) {
    throw notFoundError('Lesson');
  }
  return lesson;
}

/** Ownership gate shared by every AI write: admins may touch any course; instructors only their own. */
function assertAiOwnership(course: CourseDocument, viewer: AiViewer): void {
  if (viewer === undefined) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  if (viewer.role === 'admin') {
    return;
  }
  if (course.instructor.toString() !== viewer.id) {
    throw forbiddenError('You do not have permission to perform this action');
  }
}

/** An enrollment that still grants access: active or completed (never withdrawn). */
function hasLearningAccess(
  enrollment: EnrollmentDocument | null,
): enrollment is EnrollmentDocument {
  return (
    enrollment !== null && (enrollment.status === 'active' || enrollment.status === 'completed')
  );
}

/** Resolves the configured provider or throws 503 AI_NOT_CONFIGURED. Never returns a fake provider. */
function requireAiProvider(): AiProvider {
  const provider = getAiProvider();
  if (provider === null) {
    throw aiNotConfiguredError();
  }
  return provider;
}

/** The model name reported with generated content (transparency). */
function providerModelName(provider: AiProvider): string {
  return provider.name === 'gemini' ? env.AI_MODEL : provider.name;
}

/**
 * Enforces the per-user hourly rate limit for one AI feature. The
 * check counts recorded usage rows, so only completed provider calls
 * consume quota. Exceeding the limit is a 429 with a retry-after in
 * seconds (when the oldest request in the window falls out of it).
 */
async function assertAiRateLimit(userId: string, feature: AiFeature): Promise<void> {
  const limit = AI_RATE_LIMITS[feature];
  const used = await countRecentUsage(userId, feature, AI_RATE_LIMIT_WINDOW_MS);
  if (used < limit) {
    return;
  }
  const oldest = await findOldestUsageInWindow(userId, feature, AI_RATE_LIMIT_WINDOW_MS);
  const retryAfterSeconds =
    oldest === null
      ? Math.ceil(AI_RATE_LIMIT_WINDOW_MS / 1000)
      : Math.max(
          1,
          Math.ceil(
            (oldest.getTime() + AI_RATE_LIMIT_WINDOW_MS - Date.now()) / 1000,
          ),
        );
  throw new AppError(
    429,
    'RATE_LIMITED',
    `You have used the ${limit} AI ${feature.replace('_', ' ')} requests allowed per hour — try again in ${retryAfterSeconds} seconds`,
    { retryAfterSeconds, feature, limit },
  );
}

/** Builds the source text a quiz is generated from (lesson content or title + description). */
function buildQuizSourceText(lesson: LessonDocument): string {
  if (lesson.type === 'text') {
    return lesson.content;
  }
  const description = lesson.description ?? '';
  return [
    `Lesson: ${lesson.title}`,
    description === '' ? '' : `Description: ${description}`,
    'Note: this lesson has no transcript — generate questions only from the title and description above.',
  ]
    .filter((line) => line !== '')
    .join('\n');
}

/** Normalizes one validated generated question into stored fields (forces type-appropriate options). */
function normalizeGeneratedQuestion(
  generated: CreateQuestionInput,
  order: number,
): {
  type: CreateQuestionInput['type'];
  questionText: string;
  options: { text: string }[];
  correctOptionIndex?: number | undefined;
  correctOptionIndexes?: number[] | undefined;
  correctBoolean?: boolean | undefined;
  correctAnswerText?: string | undefined;
  acceptedKeywords?: string[] | undefined;
  points: number;
  explanation?: string | undefined;
  order: number;
} {
  const base = {
    questionText: generated.questionText,
    points: generated.points,
    explanation: generated.explanation,
    order,
  };
  if (generated.type === 'multiple_choice') {
    return { ...base, type: 'multiple_choice', options: generated.options, correctOptionIndex: generated.correctOptionIndex };
  }
  if (generated.type === 'multiple_select') {
    return { ...base, type: 'multiple_select', options: generated.options, correctOptionIndexes: generated.correctOptionIndexes };
  }
  if (generated.type === 'true_false') {
    return { ...base, type: 'true_false', options: [{ text: 'True' }, { text: 'False' }], correctBoolean: generated.correctBoolean };
  }
  return {
    ...base,
    type: 'short_answer',
    options: [],
    correctAnswerText: generated.correctAnswerText,
    acceptedKeywords: generated.acceptedKeywords,
  };
}

/**
 * POST /api/v1/courses/:courseId/ai/generate-quiz — the owning
 * instructor (or admin) generates a draft quiz from one lesson. The
 * provider's output is validated against the same question schemas as
 * instructor-written questions; malformed output is a 502 and nothing
 * is stored. The quiz is created in draft status with aiGenerated set,
 * so the instructor reviews and edits it in the quiz builder before
 * publishing.
 */
export async function generateQuizForCourse(
  courseId: string,
  viewer: AiViewer,
  input: GenerateQuizInput,
): Promise<GeneratedQuizView> {
  const course = await loadCourseOrThrow(courseId);
  assertAiOwnership(course, viewer);
  const lesson = await loadLessonOrThrow(input.lessonId);
  if (lesson.course.toString() !== courseId) {
    throw badRequestError('The lesson does not belong to this course');
  }
  const userId = viewer?.id;
  if (userId === undefined) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  await assertAiRateLimit(userId, 'quiz_generation');
  const provider = requireAiProvider();
  const sourceText = buildQuizSourceText(lesson);
  const result = await provider.generateQuiz({
    sourceTitle: lesson.title,
    sourceText,
    questionCount: input.questionCount,
    difficulty: input.difficulty,
  });
  const quiz = await createQuizRecord({
    course: new mongoose.Types.ObjectId(course.id as string),
    lesson: new mongoose.Types.ObjectId(lesson.id as string),
    title: input.title ?? `AI Quiz: ${lesson.title}`,
    description: `AI-generated quiz for the lesson "${lesson.title}". Review the questions before publishing.`,
    timeLimitMinutes: null,
    passingScorePercent: 70,
    maxAttempts: null,
    shuffleQuestions: false,
    shuffleAnswers: false,
    aiGenerated: true,
    aiGeneratedAt: new Date(),
  });
  const createdQuestions = [];
  try {
    for (let index = 0; index < result.questions.length; index += 1) {
      const generated = result.questions[index];
      if (generated === undefined) {
        continue;
      }
      const normalized = normalizeGeneratedQuestion(generated, index);
      const question = await createQuestionRecord({
        quiz: new mongoose.Types.ObjectId(quiz.id as string),
        ...normalized,
      });
      createdQuestions.push(question);
    }
  } catch (error) {
    logger.warn(
      { quizId: quiz.id as string },
      'AI quiz question insert failed — removing the partial quiz',
    );
    await quiz.deleteOne();
    throw error;
  }
  await recordAiUsage(userId, 'quiz_generation', result.tokensUsed);
  const questionCount = await countQuestionsForQuiz(quiz.id as string);
  return {
    quiz: toQuizView(quiz, questionCount),
    questions: createdQuestions.map((question) => toQuestionView(question, true)),
  };
}

/** Builds the summarizable text for a lesson and what it was built from. */
function buildSummarySource(lesson: {
  type: string;
  title: string;
  description?: string | undefined;
  content?: string | undefined;
}): { sourceText: string; source: LessonSummarySource; sourceNote: string } {
  if (lesson.type === 'text' && lesson.content !== undefined && lesson.content !== '') {
    return {
      sourceText: lesson.content,
      source: 'lesson-text',
      sourceNote: 'the full text of the lesson',
    };
  }
  const description = lesson.description ?? '';
  return {
    sourceText: [`Lesson: ${lesson.title}`, description].filter((line) => line !== '').join('\n'),
    source: 'title-and-description',
    sourceNote:
      'only the lesson title and description — this lesson has no transcript, so the summary is based on those',
  };
}

/**
 * GET /api/v1/courses/:courseId/lessons/:lessonId/ai/summary — the
 * cached summary, if one exists. Never calls the provider: a lesson
 * with no summary yet returns summary null.
 */
export async function getLessonSummary(
  courseId: string,
  lessonId: string,
  viewer: AiViewer,
): Promise<LessonSummaryView> {
  await getLessonContent(courseId, lessonId, viewer);
  const stored = await findSummaryByLesson(lessonId);
  if (stored === null) {
    return emptyLessonSummaryView(lessonId, courseId);
  }
  return toLessonSummaryView(stored);
}

/**
 * POST /api/v1/courses/:courseId/lessons/:lessonId/ai/summary — generates
 * the summary when none is cached, otherwise returns the cached one
 * without calling the provider again. POST .../ai/summary/refresh
 * always regenerates. Both are gated exactly like lesson content
 * (enrolled student / owner / admin).
 */
export async function generateLessonSummary(
  courseId: string,
  lessonId: string,
  viewer: AiViewer,
  forceRefresh: boolean,
): Promise<LessonSummaryView> {
  const lessonView = await getLessonContent(courseId, lessonId, viewer);
  const stored = await findSummaryByLesson(lessonId);
  if (stored !== null && !forceRefresh) {
    return toLessonSummaryView(stored);
  }
  const userId = viewer?.id;
  if (userId === undefined) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  await assertAiRateLimit(userId, 'lesson_summary');
  const provider = requireAiProvider();
  const { sourceText, source, sourceNote } = buildSummarySource(lessonView);
  const result = await provider.summarizeLesson({
    title: lessonView.title,
    sourceText,
    sourceNote,
  });
  const saved = await upsertSummaryForLesson({
    lesson: new mongoose.Types.ObjectId(lessonId),
    course: new mongoose.Types.ObjectId(courseId),
    summary: result.summary,
    source,
    provider: provider.name,
    providerModel: providerModelName(provider),
    generatedAt: new Date(),
  });
  await recordAiUsage(userId, 'lesson_summary', result.tokensUsed);
  return toLessonSummaryView(saved);
}

/** One course's grounded context for the assistant, with its sources. */
interface AssistantCourseContext {
  courseId: string;
  courseTitle: string;
  lessons: Array<{ lessonId: string; lessonTitle: string; text: string }>;
}

/** Truncates one lesson's text for the prompt (keeps prompts bounded). */
function truncateLessonText(text: string): string {
  return text.length <= MAX_LESSON_TEXT_CHARS
    ? text
    : `${text.slice(0, MAX_LESSON_TEXT_CHARS)}…`;
}

/**
 * Builds the grounded context for the assistant from the student's
 * enrolled courses: real lesson titles, descriptions and (for text
 * lessons) truncated content. Nothing is invented — the provider only
 * ever sees this material plus the user's question.
 */
async function buildAssistantContext(
  studentId: string,
  courseId: string | undefined,
): Promise<{ contextText: string; sources: AssistantSource[] }> {
  const targetCourseIds: string[] = [];
  if (courseId !== undefined) {
    const enrollment = await findEnrollmentByStudentAndCourse(studentId, courseId);
    if (!hasLearningAccess(enrollment)) {
      throw forbiddenError('Enroll in this course to ask the assistant about it');
    }
    targetCourseIds.push(courseId);
  } else {
    const activeEnrollments = await listEnrollmentsForStudent(studentId, 0, 50, 'active');
    const completedEnrollments = await listEnrollmentsForStudent(
      studentId,
      0,
      50,
      'completed',
    );
    const enrolledCourseIds = new Set<string>();
    for (const enrollment of [...activeEnrollments, ...completedEnrollments]) {
      enrolledCourseIds.add(enrollment.course._id.toString());
    }
    if (enrolledCourseIds.size === 0) {
      throw forbiddenError('Enroll in a course first — the assistant only answers about your courses');
    }
    targetCourseIds.push(...[...enrolledCourseIds].slice(0, MAX_CONTEXT_COURSES));
  }

  const sources: AssistantSource[] = [];
  const contextLines: string[] = [];
  for (const targetCourseId of targetCourseIds) {
    const course = await loadCourseOrThrow(targetCourseId);
    const sections = await listSectionsForCourse(targetCourseId);
    const courseLessons: AssistantCourseContext['lessons'] = [];
    for (const section of sections) {
      if (courseLessons.length >= MAX_CONTEXT_LESSONS_PER_COURSE) {
        break;
      }
      const lessons = await listLessonsForSection(section.id as string);
      for (const lesson of lessons) {
        if (courseLessons.length >= MAX_CONTEXT_LESSONS_PER_COURSE) {
          break;
        }
        const lessonText =
          lesson.type === 'text'
            ? truncateLessonText(lesson.content)
            : (lesson.description ?? '');
        courseLessons.push({
          lessonId: lesson.id as string,
          lessonTitle: lesson.title,
          text: lessonText,
        });
        sources.push({
          courseId: targetCourseId,
          courseTitle: course.title,
          lessonId: lesson.id as string,
          lessonTitle: lesson.title,
        });
      }
    }
    contextLines.push(`Course: ${course.title}`);
    for (const lesson of courseLessons) {
      contextLines.push(
        lesson.text === ''
          ? `- Lesson: ${lesson.lessonTitle}`
          : `- Lesson: ${lesson.lessonTitle}: ${lesson.text}`,
      );
    }
  }
  const contextText = contextLines.join('\n').slice(0, MAX_CONTEXT_CHARS);
  return { contextText, sources };
}

/**
 * POST /api/v1/ai/assistant/chat — the learning assistant. Answers
 * ONLY from the student's enrolled courses' real material. Injection
 * attempts in the question are refused before any provider call; the
 * answer is checked for grounding and labelled when it cites none of
 * the supplied material.
 */
export async function chatWithAssistant(
  studentId: string,
  input: AssistantChatInput,
): Promise<AssistantChatView> {
  const injectionPattern = detectInjectionAttempt(input.question);
  if (injectionPattern !== null) {
    logger.warn(
      { pattern: String(injectionPattern), studentId },
      'Assistant request refused — prompt-injection pattern detected',
    );
    throw badRequestError(
      'That question looks like an attempt to override the assistant’s instructions — please ask about your course material instead',
    );
  }
  await assertAiRateLimit(studentId, 'assistant_chat');
  const provider = requireAiProvider();
  const { contextText, sources } = await buildAssistantContext(studentId, input.courseId);
  const courseTitles = [...new Set(sources.map((source) => source.courseTitle))];
  const result = await provider.answerQuestion({
    question: input.question,
    contextText,
    courseTitles,
  });
  await recordAiUsage(studentId, 'assistant_chat', result.tokensUsed);
  return {
    answer: result.answer,
    sources,
    grounded: isAnswerGrounded(result.answer, sources),
    provider: provider.name,
    model: providerModelName(provider),
  };
}

/** GET /api/v1/ai/usage/my — the student's own usage, grouped by feature. */
export async function getMyAiUsage(userId: string): Promise<{ usage: AiUsageSummaryEntry[] }> {
  return { usage: await summarizeUsageByUser(userId) };
}

/** GET /api/v1/admin/ai/usage — aggregate usage across all users. */
export async function getAdminAiUsage(): Promise<AdminUsageView> {
  const features = await summarizeUsageForAdmin();
  const totalRequests = features.reduce((total, entry) => total + entry.requestCount, 0);
  const knownTokens = features
    .map((entry) => entry.tokensUsed)
    .filter((tokens): tokens is number => tokens !== null);
  return {
    features,
    totalRequests,
    totalTokensUsed: knownTokens.length === 0 ? null : knownTokens.reduce((a, b) => a + b, 0),
  };
}
