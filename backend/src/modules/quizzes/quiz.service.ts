import mongoose from 'mongoose';
import { logger } from '../../utils/logger';
import {
  badRequestError,
  conflictError,
  forbiddenError,
  notFoundError,
} from '../../utils/appError';
import { assertObjectId } from '../../utils/ids';
import {
  buildPaginationMeta,
  buildPaginationParams,
  type PaginationMeta,
} from '../../utils/pagination';
import { withTransaction } from '../../utils/transaction';
import type { AuthenticatedUser } from '../../middleware/authenticate';
import { CourseModel, type CourseDocument } from '../courses/course.model';
import { findCourseById } from '../courses/course.repository';
import { findLessonById } from '../curriculum/lesson.repository';
import type { LessonDocument } from '../curriculum/lesson.model';
import { findEnrollmentByStudentAndCourse } from '../enrollments/enrollment.repository';
import type { EnrollmentDocument } from '../enrollments/enrollment.model';
import { recordQuizPassed } from '../gamification/gamification.service';
import { notifyUser } from '../notifications/notification.service';
import { UserModel } from '../users/user.model';
import {
  countQuestionsForQuiz,
  createQuestion as createQuestionRecord,
  deleteQuestionById,
  deleteQuestionsForQuiz,
  findMaxQuestionOrder,
  findQuestionById,
  listQuestionsForQuiz,
  saveQuestion,
  setQuestionOrders,
} from './question.repository';
import {
  countCountedAttempts,
  countAttemptsForQuiz,
  countAttemptsForStudent,
  countAttemptsForStudentAndQuiz,
  createAttempt as createAttemptRecord,
  deleteAttemptsForQuiz,
  findAttemptById,
  findInProgressAttempt,
  isDuplicateKeyError,
  listAttemptsForQuiz,
  listAttemptsForStudent,
  listAttemptsForStudentAndQuiz,
  listScoredAttemptsForQuiz,
  saveAttempt,
} from './quizAttempt.repository';
import {
  createQuiz as createQuizRecord,
  deleteQuizById,
  deleteQuizzesForCourse as deleteQuizRecordsForCourse,
  findQuizById,
  listPublishedQuizzesForCourse,
  listQuizzesForCourse,
  saveQuiz,
} from './quiz.repository';
import {
  TRUE_FALSE_OPTIONS,
  toQuestionView,
  type QuestionDocument,
  type QuestionType,
} from './question.model';
import {
  toAvailableQuizView,
  toQuizView,
  QuizModel,
  type AvailableQuizView,
  type QuizDocument,
  type QuizView,
} from './quiz.model';
import {
  toAttemptSummaryView,
  type AnswerValue,
  type AttemptInProgressView,
  type AttemptQuestionView,
  type AttemptReviewItem,
  type AttemptReviewView,
  type AttemptSummaryView,
  type OptionOrderEntry,
  type QuizAttemptDocument,
  type StoredAnswer,
} from './quizAttempt.model';
import {
  computePercentage,
  mapDisplayIndexToOriginal,
  mapOriginalIndexToDisplay,
  scoreQuestionAnswer,
  shuffledCopy,
} from './scoring';
import type {
  AttemptListQuery,
  CreateQuestionInput,
  CreateQuizInput,
  MyAttemptListQuery,
  SubmitAttemptInput,
  UpdateQuestionInput,
  UpdateQuizInput,
} from './quiz.validators';

/** A viewer: the authenticated user, or undefined for anonymous requests. */
export type QuizViewer = Pick<AuthenticatedUser, 'id' | 'role'> | undefined;

export interface QuizDetailView {
  quiz: QuizView;
  questions: ReturnType<typeof toQuestionView>[];
}

export interface QuizListView {
  quizzes: QuizView[];
}

export interface AvailableQuizListView {
  quizzes: AvailableQuizView[];
}

export interface AttemptListView {
  attempts: AttemptSummaryView[];
  pagination: PaginationMeta;
}

export interface QuestionStatView {
  questionId: string;
  questionText: string;
  type: QuestionType;
  answeredCount: number;
  correctCount: number;
  /** Null when no submitted attempt answered this question yet. */
  correctRate: number | null;
}

export interface QuizAnalyticsView {
  quiz: QuizView;
  totalAttempts: number;
  submittedAttempts: number;
  passedAttempts: number;
  /** Null when no attempt has been submitted yet. */
  passRate: number | null;
  /** Null when no attempt has been submitted yet. */
  averagePercentage: number | null;
  questions: QuestionStatView[];
  attempts: AttemptSummaryView[];
  pagination: PaginationMeta;
}

/** The merged, type-checked fields of a question (create + update share this shape). */
interface QuestionFields {
  type: QuestionType;
  questionText: string;
  options: { text: string }[];
  correctOptionIndex?: number | undefined;
  correctOptionIndexes?: number[] | undefined;
  correctBoolean?: boolean | undefined;
  correctAnswerText?: string | undefined;
  acceptedKeywords?: string[] | undefined;
  points: number;
  explanation?: string | undefined;
}

/** Loads a course document or 404s. Invalid ids are 404s, never 500s. */
async function loadCourseOrThrow(courseId: string): Promise<CourseDocument> {
  const course = await findCourseById(assertObjectId(courseId, 'Course'));
  if (course === null) {
    throw notFoundError('Course');
  }
  return course;
}

/** Loads a quiz document or 404s. */
async function loadQuizOrThrow(quizId: string): Promise<QuizDocument> {
  const quiz = await findQuizById(assertObjectId(quizId, 'Quiz'));
  if (quiz === null) {
    throw notFoundError('Quiz');
  }
  return quiz;
}

/** Loads a question document or 404s. */
async function loadQuestionOrThrow(questionId: string): Promise<QuestionDocument> {
  const question = await findQuestionById(assertObjectId(questionId, 'Question'));
  if (question === null) {
    throw notFoundError('Question');
  }
  return question;
}

/** Loads an attempt document or 404s. */
async function loadAttemptOrThrow(attemptId: string): Promise<QuizAttemptDocument> {
  const attempt = await findAttemptById(assertObjectId(attemptId, 'Attempt'));
  if (attempt === null) {
    throw notFoundError('Attempt');
  }
  return attempt;
}

/** True when the viewer owns the course or is an admin. */
function isCourseOwnerOrAdmin(course: CourseDocument, viewer: QuizViewer): boolean {
  if (viewer === undefined) {
    return false;
  }
  return viewer.role === 'admin' || course.instructor.toString() === viewer.id;
}

/**
 * Ownership gate shared by every quiz write: admins may touch any
 * course; an instructor may only touch their own. Students never reach
 * here (routes enforce instructor/admin roles first).
 */
function assertQuizOwnership(course: CourseDocument, viewer: QuizViewer): void {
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

/**
 * Loads a course for a student-facing quiz endpoint. Published courses
 * are open to any enrolled student; unpublished courses are 404s to
 * strangers — the owner, an admin, or an enrolled student may still
 * reach them (a course can be unpublished after students enrolled).
 * Non-enrolled students on a published course get 403 from the caller.
 */
async function loadCourseForQuizStudent(
  courseId: string,
  viewer: QuizViewer,
): Promise<CourseDocument> {
  const course = await loadCourseOrThrow(courseId);
  if (course.status === 'published' || isCourseOwnerOrAdmin(course, viewer)) {
    return course;
  }
  if (viewer !== undefined) {
    const enrollment = await findEnrollmentByStudentAndCourse(viewer.id, courseId);
    if (hasLearningAccess(enrollment)) {
      return course;
    }
  }
  throw notFoundError('Course');
}

/** Throws 403 unless the student holds an active/completed enrollment. */
async function assertEnrolled(studentId: string, courseId: string): Promise<void> {
  const enrollment = await findEnrollmentByStudentAndCourse(studentId, courseId);
  if (!hasLearningAccess(enrollment)) {
    throw forbiddenError('Enroll in this course to take its quizzes');
  }
}

/**
 * Validates a lesson link: the lesson must exist and belong to the same
 * course. A lesson of another course is a 400 (the caller's data is
 * wrong); a missing lesson is a 404.
 */
async function loadLessonForCourse(
  lessonId: string,
  courseId: string,
): Promise<LessonDocument> {
  const lesson = await findLessonById(assertObjectId(lessonId, 'Lesson'));
  if (lesson === null) {
    throw notFoundError('Lesson');
  }
  if (lesson.course.toString() !== courseId) {
    throw badRequestError('The lesson does not belong to this course');
  }
  return lesson;
}

/**
 * Validates merged question fields server-side (defense in depth — the
 * Zod validators already check creates, but updates merge with stored
 * values, so the merged shape is re-checked here before it is saved).
 */
function assertQuestionFieldsValid(fields: QuestionFields): void {
  if (fields.type === 'multiple_choice') {
    if (fields.options.length < 2 || fields.options.length > 6) {
      throw badRequestError('Multiple choice questions need 2 to 6 options');
    }
    if (
      fields.correctOptionIndex === undefined ||
      fields.correctOptionIndex < 0 ||
      fields.correctOptionIndex >= fields.options.length
    ) {
      throw badRequestError('Correct option index is out of range');
    }
    return;
  }
  if (fields.type === 'multiple_select') {
    if (fields.options.length < 2 || fields.options.length > 8) {
      throw badRequestError('Multiple select questions need 2 to 8 options');
    }
    const correctIndexes = fields.correctOptionIndexes ?? [];
    if (correctIndexes.length === 0) {
      throw badRequestError('Pick at least one correct option');
    }
    if (new Set(correctIndexes).size !== correctIndexes.length) {
      throw badRequestError('Correct option indexes must be unique');
    }
    if (correctIndexes.some((index) => index < 0 || index >= fields.options.length)) {
      throw badRequestError('A correct option index is out of range');
    }
    return;
  }
  if (fields.type === 'true_false') {
    if (fields.correctBoolean === undefined) {
      throw badRequestError('True/false questions need a correct value');
    }
    return;
  }
  const hasAnswer =
    fields.correctAnswerText !== undefined && fields.correctAnswerText !== '';
  const hasKeywords =
    fields.acceptedKeywords !== undefined && fields.acceptedKeywords.length > 0;
  if (!hasAnswer && !hasKeywords) {
    throw badRequestError('Short answer questions need an accepted answer or keywords');
  }
}

/** Normalizes a create payload into stored fields (forces type-appropriate options). */
function normalizeCreatedQuestion(input: CreateQuestionInput): QuestionFields {
  if (input.type === 'multiple_choice') {
    return {
      type: 'multiple_choice',
      questionText: input.questionText,
      options: input.options,
      correctOptionIndex: input.correctOptionIndex,
      points: input.points,
      explanation: input.explanation,
    };
  }
  if (input.type === 'multiple_select') {
    return {
      type: 'multiple_select',
      questionText: input.questionText,
      options: input.options,
      correctOptionIndexes: input.correctOptionIndexes,
      points: input.points,
      explanation: input.explanation,
    };
  }
  if (input.type === 'true_false') {
    return {
      type: 'true_false',
      questionText: input.questionText,
      options: [...TRUE_FALSE_OPTIONS],
      correctBoolean: input.correctBoolean,
      points: input.points,
      explanation: input.explanation,
    };
  }
  return {
    type: 'short_answer',
    questionText: input.questionText,
    options: [],
    correctAnswerText: input.correctAnswerText,
    acceptedKeywords: input.acceptedKeywords,
    points: input.points,
    explanation: input.explanation,
  };
}

/**
 * Merges an update payload over a stored question. A type change drops
 * the old type's correct-answer fields (a null explicitly clears one);
 * true/false and short-answer questions always carry forced options.
 */
function buildUpdatedQuestionFields(
  question: QuestionDocument,
  input: UpdateQuestionInput,
): QuestionFields {
  const mergedType = input.type ?? question.type;
  const typeChanged = input.type !== undefined && input.type !== question.type;
  const candidate: QuestionFields = {
    type: mergedType,
    questionText: input.questionText ?? question.questionText,
    options: input.options ?? question.options.map((option) => ({ text: option.text })),
    correctOptionIndex:
      input.correctOptionIndex === null
        ? undefined
        : (input.correctOptionIndex ?? (typeChanged ? undefined : question.correctOptionIndex)),
    correctOptionIndexes:
      input.correctOptionIndexes === null
        ? undefined
        : (input.correctOptionIndexes ??
          (typeChanged ? undefined : question.correctOptionIndexes)),
    correctBoolean:
      input.correctBoolean === null
        ? undefined
        : (input.correctBoolean ?? (typeChanged ? undefined : question.correctBoolean)),
    correctAnswerText:
      input.correctAnswerText === null
        ? undefined
        : (input.correctAnswerText ?? (typeChanged ? undefined : question.correctAnswerText)),
    acceptedKeywords:
      input.acceptedKeywords === null
        ? undefined
        : (input.acceptedKeywords ?? (typeChanged ? undefined : question.acceptedKeywords)),
    points: input.points ?? question.points,
    explanation:
      input.explanation === null ? undefined : (input.explanation ?? question.explanation),
  };
  if (mergedType === 'true_false') {
    candidate.options = [...TRUE_FALSE_OPTIONS];
  }
  if (mergedType === 'short_answer') {
    candidate.options = [];
  }
  return candidate;
}

/** Writes validated fields onto a question document, clearing stale correct answers. */
function applyQuestionFields(question: QuestionDocument, fields: QuestionFields): void {
  question.type = fields.type;
  question.questionText = fields.questionText;
  question.options = fields.options;
  question.points = fields.points;
  question.explanation = fields.explanation === '' ? undefined : fields.explanation;
  question.correctOptionIndex =
    fields.type === 'multiple_choice' ? fields.correctOptionIndex : undefined;
  question.correctOptionIndexes =
    fields.type === 'multiple_select' ? fields.correctOptionIndexes : undefined;
  question.correctBoolean =
    fields.type === 'true_false' ? fields.correctBoolean : undefined;
  question.correctAnswerText =
    fields.type === 'short_answer'
      ? fields.correctAnswerText === ''
        ? undefined
        : fields.correctAnswerText
      : undefined;
  question.acceptedKeywords =
    fields.type === 'short_answer' ? fields.acceptedKeywords : undefined;
}

/** The deadline for a timed attempt; null when the quiz is untimed. */
function attemptDeadline(
  attempt: QuizAttemptDocument,
  quiz: QuizDocument,
): Date | null {
  if (quiz.timeLimitMinutes === null || quiz.timeLimitMinutes === undefined) {
    return null;
  }
  return new Date(attempt.startedAt.getTime() + quiz.timeLimitMinutes * 60 * 1000);
}

/**
 * Builds the attempt snapshot: the question order (shuffled when the
 * quiz shuffles questions) and, per question, the display order of its
 * options (`order[displayIndex] = originalIndex`, identity when the
 * quiz does not shuffle answers).
 */
function buildAttemptSnapshot(
  questions: QuestionDocument[],
  quiz: QuizDocument,
): { questionOrder: mongoose.Types.ObjectId[]; optionOrders: OptionOrderEntry[] } {
  const orderedQuestions = quiz.shuffleQuestions ? shuffledCopy(questions) : [...questions];
  const questionOrder = orderedQuestions.map(
    (question) => new mongoose.Types.ObjectId(question.id as string),
  );
  const optionOrders: OptionOrderEntry[] = orderedQuestions.map((question) => {
    const originalIndexes = question.options.map((_option, index) => index);
    const displayOrder = quiz.shuffleAnswers
      ? shuffledCopy(originalIndexes)
      : originalIndexes;
    return {
      question: new mongoose.Types.ObjectId(question.id as string),
      order: displayOrder,
    };
  });
  return { questionOrder, optionOrders };
}

/** Presents the attempt's questions in snapshot order, options permuted, no answers. */
function presentAttemptQuestions(
  questions: QuestionDocument[],
  attempt: QuizAttemptDocument,
): AttemptQuestionView[] {
  const questionById = new Map(questions.map((question) => [question.id as string, question]));
  const optionOrderByQuestionId = new Map(
    attempt.optionOrders.map((entry) => [entry.question.toString(), entry.order]),
  );
  const presented: AttemptQuestionView[] = [];
  attempt.questionOrder.forEach((questionId, displayPosition) => {
    const question = questionById.get(questionId.toString());
    if (question === undefined) {
      return;
    }
    const optionOrder =
      optionOrderByQuestionId.get(questionId.toString()) ??
      question.options.map((_option, index) => index);
    const displayedOptions = optionOrder
      .map((originalIndex) => question.options[originalIndex])
      .filter((option): option is { text: string } => option !== undefined)
      .map((option) => ({ text: option.text }));
    presented.push({
      id: question.id as string,
      type: question.type,
      questionText: question.questionText,
      options: displayedOptions,
      points: question.points,
      order: displayPosition,
    });
  });
  return presented;
}

/** The correct answer of a question, translated into the display space the student saw. */
function correctAnswerInDisplaySpace(
  question: QuestionDocument,
  optionOrder: number[],
): AnswerValue {
  if (question.type === 'multiple_choice') {
    return mapOriginalIndexToDisplay(optionOrder, question.correctOptionIndex ?? 0);
  }
  if (question.type === 'multiple_select') {
    return (question.correctOptionIndexes ?? []).map((index) =>
      mapOriginalIndexToDisplay(optionOrder, index),
    );
  }
  if (question.type === 'true_false') {
    return question.correctBoolean ?? false;
  }
  return question.correctAnswerText ?? '';
}

/** Builds the full per-question review for a scored attempt. */
function buildAttemptReview(
  attempt: QuizAttemptDocument,
  quiz: QuizDocument,
  questions: QuestionDocument[],
): AttemptReviewView {
  const questionById = new Map(questions.map((question) => [question.id as string, question]));
  const optionOrderByQuestionId = new Map(
    attempt.optionOrders.map((entry) => [entry.question.toString(), entry.order]),
  );
  const answerByQuestionId = new Map(
    attempt.answers.map((answer) => [answer.question.toString(), answer]),
  );
  const review: AttemptReviewItem[] = [];
  for (const questionId of attempt.questionOrder) {
    const question = questionById.get(questionId.toString());
    if (question === undefined) {
      continue;
    }
    const optionOrder =
      optionOrderByQuestionId.get(questionId.toString()) ??
      question.options.map((_option, index) => index);
    const displayedOptions = optionOrder
      .map((originalIndex) => question.options[originalIndex])
      .filter((option): option is { text: string } => option !== undefined)
      .map((option) => ({ text: option.text }));
    const storedAnswer = answerByQuestionId.get(questionId.toString());
    const item: AttemptReviewItem = {
      questionId: question.id as string,
      questionText: question.questionText,
      type: question.type,
      options: displayedOptions,
      correctAnswer: correctAnswerInDisplaySpace(question, optionOrder),
      isCorrect: storedAnswer?.isCorrect ?? false,
      pointsEarned: storedAnswer?.pointsEarned ?? 0,
      points: question.points,
    };
    if (storedAnswer !== undefined) {
      item.selectedAnswer = storedAnswer.selectedAnswer;
    }
    if (question.acceptedKeywords !== undefined) {
      item.acceptedKeywords = [...question.acceptedKeywords];
    }
    if (question.explanation !== undefined) {
      item.explanation = question.explanation;
    }
    review.push(item);
  }
  return {
    id: attempt.id as string,
    quizId: attempt.quiz.toString(),
    quizTitle: quiz.title,
    courseId: quiz.course.toString(),
    status: attempt.status as Exclude<typeof attempt.status, 'in_progress'>,
    score: attempt.score,
    totalPoints: attempt.totalPoints,
    percentage: attempt.percentage,
    passed: attempt.passed,
    passingScorePercent: quiz.passingScorePercent,
    startedAt: attempt.startedAt.toISOString(),
    submittedAt: attempt.submittedAt?.toISOString() ?? attempt.startedAt.toISOString(),
    timeSpentSeconds: attempt.timeSpentSeconds ?? 0,
    review,
  };
}

/** Maps a submitted answer from display space back to original option space for scoring. */
function mapSubmittedAnswerToOriginal(
  selectedAnswer: AnswerValue | undefined,
  optionOrder: number[],
): AnswerValue | undefined {
  if (selectedAnswer === undefined) {
    return undefined;
  }
  if (typeof selectedAnswer === 'number') {
    return mapDisplayIndexToOriginal(optionOrder, selectedAnswer);
  }
  if (Array.isArray(selectedAnswer)) {
    return selectedAnswer.map((index) => mapDisplayIndexToOriginal(optionOrder, index));
  }
  return selectedAnswer;
}

/**
 * Scores a submission server-side and closes the attempt. Only the
 * questions still present in the snapshot are scored; answers for
 * unknown questions are ignored. A submission past the deadline is
 * still scored, but the attempt closes as `expired` instead of
 * `submitted`.
 */
async function scoreAndCloseAttempt(
  attempt: QuizAttemptDocument,
  quiz: QuizDocument,
  submittedAnswers: SubmitAttemptInput['answers'],
  now: Date,
): Promise<void> {
  const questions = await listQuestionsForQuiz(quiz.id as string);
  const questionById = new Map(questions.map((question) => [question.id as string, question]));
  const optionOrderByQuestionId = new Map(
    attempt.optionOrders.map((entry) => [entry.question.toString(), entry.order]),
  );
  const submittedByQuestionId = new Map(
    submittedAnswers.map((answer) => [answer.questionId, answer.selectedAnswer]),
  );
  const deadline = attemptDeadline(attempt, quiz);
  const isLate = deadline !== null && now > deadline;
  const scoredAnswers: StoredAnswer[] = [];
  let totalPoints = 0;
  let score = 0;
  for (const questionId of attempt.questionOrder) {
    const question = questionById.get(questionId.toString());
    if (question === undefined) {
      continue;
    }
    totalPoints += question.points;
    const submitted = submittedByQuestionId.get(questionId.toString());
    if (submitted === undefined) {
      continue;
    }
    const optionOrder =
      optionOrderByQuestionId.get(questionId.toString()) ??
      question.options.map((_option, index) => index);
    const originalAnswer = mapSubmittedAnswerToOriginal(submitted, optionOrder);
    const result = scoreQuestionAnswer(question, originalAnswer);
    score += result.pointsEarned;
    scoredAnswers.push({
      question: new mongoose.Types.ObjectId(questionId.toString()),
      selectedAnswer: submitted,
      isCorrect: result.isCorrect,
      pointsEarned: result.pointsEarned,
    });
  }
  attempt.answers = scoredAnswers;
  attempt.score = score;
  attempt.totalPoints = totalPoints;
  attempt.percentage = computePercentage(score, totalPoints);
  attempt.passed = attempt.percentage >= quiz.passingScorePercent;
  attempt.status = isLate ? 'expired' : 'submitted';
  attempt.submittedAt = now;
  attempt.timeSpentSeconds = Math.floor(
    (now.getTime() - attempt.startedAt.getTime()) / 1000,
  );
  await saveAttempt(attempt);
}

/**
 * Closes a timed attempt that ran past its deadline without a
 * submission (a backstop for a browser that never submitted): it scores
 * 0 with the deadline as its submission time. Returns true when the
 * attempt was expired by this call.
 */
async function expireAttemptIfOverdue(
  attempt: QuizAttemptDocument,
  quiz: QuizDocument,
  now: Date,
): Promise<boolean> {
  if (attempt.status !== 'in_progress') {
    return false;
  }
  const deadline = attemptDeadline(attempt, quiz);
  if (deadline === null || now <= deadline) {
    return false;
  }
  const questions = await listQuestionsForQuiz(quiz.id as string);
  const presentQuestions = questions.filter((question) =>
    attempt.questionOrder.some(
      (questionId) => questionId.toString() === (question.id as string),
    ),
  );
  attempt.status = 'expired';
  attempt.submittedAt = deadline;
  attempt.timeSpentSeconds = Math.floor(
    (deadline.getTime() - attempt.startedAt.getTime()) / 1000,
  );
  attempt.totalPoints = presentQuestions.reduce(
    (total, question) => total + question.points,
    0,
  );
  attempt.score = 0;
  attempt.percentage = 0;
  attempt.passed = false;
  attempt.answers = [];
  await saveAttempt(attempt);
  return true;
}

async function buildQuizView(quiz: QuizDocument): Promise<QuizView> {
  const questionCount = await countQuestionsForQuiz(quiz.id as string);
  return toQuizView(quiz, questionCount);
}

async function buildQuizViews(quizzes: QuizDocument[]): Promise<QuizView[]> {
  const views: QuizView[] = [];
  for (const quiz of quizzes) {
    views.push(await buildQuizView(quiz));
  }
  return views;
}

/** POST /courses/:courseId/quizzes — creates a draft quiz for the owning instructor. */
export async function createQuiz(
  courseId: string,
  viewer: QuizViewer,
  input: CreateQuizInput,
): Promise<QuizView> {
  const course = await loadCourseOrThrow(courseId);
  assertQuizOwnership(course, viewer);
  let lessonId: mongoose.Types.ObjectId | null | undefined;
  if (input.lessonId !== undefined) {
    const lesson = await loadLessonForCourse(input.lessonId, course.id as string);
    lessonId = new mongoose.Types.ObjectId(lesson.id as string);
  }
  const quiz = await createQuizRecord({
    course: new mongoose.Types.ObjectId(course.id as string),
    lesson: lessonId,
    title: input.title,
    description: input.description,
    timeLimitMinutes: input.timeLimitMinutes ?? null,
    passingScorePercent: input.passingScorePercent,
    maxAttempts: input.maxAttempts ?? null,
    shuffleQuestions: input.shuffleQuestions,
    shuffleAnswers: input.shuffleAnswers,
  });
  return buildQuizView(quiz);
}

/** GET /courses/:courseId/quizzes — the instructor's builder list (with correct answers via getQuiz). */
export async function listCourseQuizzes(
  courseId: string,
  viewer: QuizViewer,
): Promise<QuizListView> {
  const course = await loadCourseOrThrow(courseId);
  assertQuizOwnership(course, viewer);
  const quizzes = await listQuizzesForCourse(course.id as string);
  return { quizzes: await buildQuizViews(quizzes) };
}

/**
 * GET /courses/:courseId/quizzes/available — the published quizzes an
 * enrolled student may attempt, with attempts used / remaining. Correct
 * answers are never part of this response.
 */
export async function listAvailableQuizzes(
  courseId: string,
  studentId: string,
): Promise<AvailableQuizListView> {
  const viewer: QuizViewer = { id: studentId, role: 'student' };
  await loadCourseForQuizStudent(courseId, viewer);
  await assertEnrolled(studentId, courseId);
  const quizzes = await listPublishedQuizzesForCourse(courseId);
  const available: AvailableQuizView[] = [];
  for (const quiz of quizzes) {
    const questionCount = await countQuestionsForQuiz(quiz.id as string);
    const attemptsUsed = await countCountedAttempts(quiz.id as string, studentId);
    available.push(toAvailableQuizView(quiz, questionCount, attemptsUsed));
  }
  return { quizzes: available };
}

/** GET /quizzes/:quizId — full instructor detail: the quiz plus its questions with answers. */
export async function getQuiz(
  quizId: string,
  viewer: QuizViewer,
): Promise<QuizDetailView> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  const questions = await listQuestionsForQuiz(quiz.id as string);
  return {
    quiz: await buildQuizView(quiz),
    questions: questions.map((question) => toQuestionView(question, true)),
  };
}

/** PATCH /quizzes/:quizId — owner instructor or admin (status changes go through publish/unpublish). */
export async function updateQuiz(
  quizId: string,
  viewer: QuizViewer,
  input: UpdateQuizInput,
): Promise<QuizView> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  if (input.lessonId !== undefined) {
    if (input.lessonId === null) {
      quiz.lesson = null;
    } else {
      const lesson = await loadLessonForCourse(input.lessonId, course.id as string);
      quiz.lesson = new mongoose.Types.ObjectId(lesson.id as string);
    }
  }
  if (input.title !== undefined) {
    quiz.title = input.title;
  }
  if (input.description !== undefined) {
    quiz.description =
      input.description === null || input.description === '' ? undefined : input.description;
  }
  if (input.timeLimitMinutes !== undefined) {
    quiz.timeLimitMinutes = input.timeLimitMinutes;
  }
  if (input.passingScorePercent !== undefined) {
    quiz.passingScorePercent = input.passingScorePercent;
  }
  if (input.maxAttempts !== undefined) {
    quiz.maxAttempts = input.maxAttempts;
  }
  if (input.shuffleQuestions !== undefined) {
    quiz.shuffleQuestions = input.shuffleQuestions;
  }
  if (input.shuffleAnswers !== undefined) {
    quiz.shuffleAnswers = input.shuffleAnswers;
  }
  await saveQuiz(quiz);
  return buildQuizView(quiz);
}

/** DELETE /quizzes/:quizId — owner/admin; deletes the quiz, its questions and its attempts. */
export async function deleteQuiz(
  quizId: string,
  viewer: QuizViewer,
): Promise<{ deleted: boolean }> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  await withTransaction(async (session) => {
    await deleteQuestionsForQuiz(quiz.id as string, session);
    await deleteAttemptsForQuiz(quiz.id as string, session);
    await deleteQuizById(quiz.id as string, session);
  });
  return { deleted: true };
}

/** POST /quizzes/:quizId/publish — a quiz needs at least one question before it can go live. */
export async function publishQuiz(quizId: string, viewer: QuizViewer): Promise<QuizView> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  if (quiz.status === 'published') {
    throw conflictError('This quiz is already published');
  }
  const questionCount = await countQuestionsForQuiz(quiz.id as string);
  if (questionCount === 0) {
    throw badRequestError('Add at least one question before publishing this quiz');
  }
  quiz.status = 'published';
  await saveQuiz(quiz);
  return buildQuizView(quiz);
}

/** POST /quizzes/:quizId/unpublish — back to draft; live attempts may still be submitted. */
export async function unpublishQuiz(quizId: string, viewer: QuizViewer): Promise<QuizView> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  if (quiz.status === 'draft') {
    throw conflictError('This quiz is already a draft');
  }
  quiz.status = 'draft';
  await saveQuiz(quiz);
  return buildQuizView(quiz);
}

/** POST /quizzes/:quizId/questions — appends a question at the end. */
export async function createQuestion(
  quizId: string,
  viewer: QuizViewer,
  input: CreateQuestionInput,
): Promise<ReturnType<typeof toQuestionView>> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  const fields = normalizeCreatedQuestion(input);
  assertQuestionFieldsValid(fields);
  const nextOrder = (await findMaxQuestionOrder(quiz.id as string)) + 1;
  const question = await createQuestionRecord({
    quiz: new mongoose.Types.ObjectId(quiz.id as string),
    type: fields.type,
    questionText: fields.questionText,
    options: fields.options,
    correctOptionIndex: fields.correctOptionIndex,
    correctOptionIndexes: fields.correctOptionIndexes,
    correctBoolean: fields.correctBoolean,
    correctAnswerText: fields.correctAnswerText,
    acceptedKeywords: fields.acceptedKeywords,
    points: fields.points,
    explanation: fields.explanation,
    order: nextOrder,
  });
  return toQuestionView(question, true);
}

/** GET /quizzes/:quizId/questions — the instructor's question list, with correct answers. */
export async function listQuizQuestions(
  quizId: string,
  viewer: QuizViewer,
): Promise<ReturnType<typeof toQuestionView>[]> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  const questions = await listQuestionsForQuiz(quiz.id as string);
  return questions.map((question) => toQuestionView(question, true));
}

/** PATCH /questions/:questionId — edits a question (merged values re-validated). */
export async function updateQuestion(
  questionId: string,
  viewer: QuizViewer,
  input: UpdateQuestionInput,
): Promise<ReturnType<typeof toQuestionView>> {
  const question = await loadQuestionOrThrow(questionId);
  const quiz = await loadQuizOrThrow(question.quiz.toString());
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  const fields = buildUpdatedQuestionFields(question, input);
  assertQuestionFieldsValid(fields);
  applyQuestionFields(question, fields);
  await saveQuestion(question);
  return toQuestionView(question, true);
}

/** DELETE /questions/:questionId — removes one question. */
export async function deleteQuestion(
  questionId: string,
  viewer: QuizViewer,
): Promise<{ deleted: boolean }> {
  const question = await loadQuestionOrThrow(questionId);
  const quiz = await loadQuizOrThrow(question.quiz.toString());
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  await deleteQuestionById(question.id as string);
  return { deleted: true };
}

/**
 * POST /quizzes/:quizId/questions/reorder — persists a new question
 * order. The id list must contain exactly the quiz's questions (same
 * set, no duplicates, no strangers) or the request is rejected.
 */
export async function reorderQuestions(
  quizId: string,
  viewer: QuizViewer,
  questionIds: string[],
): Promise<ReturnType<typeof toQuestionView>[]> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  const existingQuestions = await listQuestionsForQuiz(quiz.id as string);
  const existingIds = new Set(existingQuestions.map((question) => question.id as string));
  const requestedIds = new Set(questionIds);
  if (existingIds.size !== requestedIds.size) {
    throw badRequestError('The reorder list must contain exactly the quiz questions');
  }
  for (const questionId of requestedIds) {
    if (!existingIds.has(questionId)) {
      throw badRequestError('The reorder list must contain exactly the quiz questions');
    }
  }
  await setQuestionOrders(questionIds);
  const reorderedQuestions = await listQuestionsForQuiz(quiz.id as string);
  return reorderedQuestions.map((question) => toQuestionView(question, true));
}

/**
 * POST /quizzes/:quizId/attempts — starts an attempt for an enrolled
 * student. The quiz must be published; maxAttempts and the
 * one-in-progress rule are enforced. The response carries the questions
 * WITHOUT correct answers (and without explanations).
 */
export async function startAttempt(
  quizId: string,
  studentId: string,
): Promise<AttemptInProgressView> {
  const quiz = await loadQuizOrThrow(quizId);
  if (quiz.status !== 'published') {
    throw notFoundError('Quiz');
  }
  const viewer: QuizViewer = { id: studentId, role: 'student' };
  await loadCourseForQuizStudent(quiz.course.toString(), viewer);
  await assertEnrolled(studentId, quiz.course.toString());
  if (quiz.maxAttempts !== null && quiz.maxAttempts !== undefined) {
    const attemptsUsed = await countCountedAttempts(quiz.id as string, studentId);
    if (attemptsUsed >= quiz.maxAttempts) {
      throw conflictError('You have used all attempts for this quiz');
    }
  }
  const existingAttempt = await findInProgressAttempt(quiz.id as string, studentId);
  if (existingAttempt !== null) {
    throw conflictError('You already have an attempt in progress for this quiz', {
      attemptId: existingAttempt.id as string,
    });
  }
  const questions = await listQuestionsForQuiz(quiz.id as string);
  if (questions.length === 0) {
    throw conflictError('This quiz has no questions yet');
  }
  const snapshot = buildAttemptSnapshot(questions, quiz);
  let attempt: QuizAttemptDocument;
  try {
    attempt = await createAttemptRecord({
      quiz: new mongoose.Types.ObjectId(quiz.id as string),
      student: new mongoose.Types.ObjectId(studentId),
      questionOrder: snapshot.questionOrder,
      optionOrders: snapshot.optionOrders,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const racedAttempt = await findInProgressAttempt(quiz.id as string, studentId);
      throw conflictError('You already have an attempt in progress for this quiz', {
        attemptId: racedAttempt?.id as string | undefined,
      });
    }
    throw error;
  }
  const deadline = attemptDeadline(attempt, quiz);
  const view: AttemptInProgressView = {
    id: attempt.id as string,
    quizId: quiz.id as string,
    quizTitle: quiz.title,
    courseId: quiz.course.toString(),
    status: 'in_progress',
    questions: presentAttemptQuestions(questions, attempt),
    totalPoints: questions.reduce((total, question) => total + question.points, 0),
    timeLimitMinutes: quiz.timeLimitMinutes ?? null,
    passingScorePercent: quiz.passingScorePercent,
    startedAt: attempt.startedAt.toISOString(),
  };
  if (deadline !== null) {
    view.expiresAt = deadline.toISOString();
  }
  return view;
}

/** GET /quizzes/:quizId/attempts/my — the student's own attempts for one quiz. */
export async function listMyAttemptsForQuiz(
  quizId: string,
  studentId: string,
  query: AttemptListQuery,
): Promise<AttemptListView> {
  const quiz = await loadQuizOrThrow(quizId);
  const viewer: QuizViewer = { id: studentId, role: 'student' };
  await loadCourseForQuizStudent(quiz.course.toString(), viewer);
  await assertEnrolled(studentId, quiz.course.toString());
  const pagination = buildPaginationParams(query.page, query.limit);
  const [attempts, totalItems] = await Promise.all([
    listAttemptsForStudentAndQuiz(
      quiz.id as string,
      studentId,
      pagination.skip,
      pagination.limit,
    ),
    countAttemptsForStudentAndQuiz(quiz.id as string, studentId),
  ]);
  const course = await loadCourseOrThrow(quiz.course.toString());
  return {
    attempts: attempts.map((attempt) =>
      toAttemptSummaryView(attempt, quiz.title, quiz.course.toString(), course.title),
    ),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/** GET /attempts/my — the student's attempts across all quizzes, newest first. */
export async function listMyAttempts(
  studentId: string,
  query: MyAttemptListQuery,
): Promise<AttemptListView> {
  const pagination = buildPaginationParams(query.page, query.limit);
  const [attempts, totalItems] = await Promise.all([
    listAttemptsForStudent(studentId, pagination.skip, pagination.limit, query.status),
    countAttemptsForStudent(studentId, query.status),
  ]);
  const quizIds = [...new Set(attempts.map((attempt) => attempt.quiz.toString()))];
  const quizzes = await QuizModel.find({ _id: { $in: quizIds } })
    .lean()
    .exec();
  const quizById = new Map(
    quizzes.map((quiz) => [quiz._id.toString(), quiz] as const),
  );
  const courseIds = [
    ...new Set(quizzes.map((quiz) => quiz.course.toString())),
  ];
  const courses = await CourseModel.find({ _id: { $in: courseIds } })
    .select('title')
    .lean()
    .exec();
  const courseTitleById = new Map(
    courses.map((course) => [course._id.toString(), course.title] as const),
  );
  return {
    attempts: attempts.map((attempt) => {
      const quiz = quizById.get(attempt.quiz.toString());
      return toAttemptSummaryView(
        attempt,
        quiz?.title ?? 'Quiz',
        quiz?.course.toString() ?? '',
        quiz === undefined
          ? undefined
          : courseTitleById.get(quiz.course.toString()),
      );
    }),
    pagination: buildPaginationMeta(totalItems, pagination),
  };
}

/**
 * GET /attempts/:attemptId — the student's own attempt, or the owning
 * instructor/admin's view of it. In progress: the live questions
 * (without answers). Submitted/expired: the full review. Abandoned:
 * the summary. A timed attempt that ran out is expired on read.
 */
export async function getAttempt(
  attemptId: string,
  viewer: QuizViewer,
): Promise<AttemptInProgressView | AttemptReviewView | AttemptSummaryView> {
  const attempt = await loadAttemptOrThrow(attemptId);
  const quiz = await loadQuizOrThrow(attempt.quiz.toString());
  const course = await loadCourseOrThrow(quiz.course.toString());
  if (viewer === undefined) {
    throw notFoundError('Attempt');
  }
  if (viewer.role === 'student') {
    if (attempt.student.toString() !== viewer.id) {
      throw notFoundError('Attempt');
    }
  } else if (!isCourseOwnerOrAdmin(course, viewer)) {
    throw forbiddenError('You do not have permission to perform this action');
  }
  const now = new Date();
  await expireAttemptIfOverdue(attempt, quiz, now);
  if (attempt.status === 'in_progress') {
    const questions = await listQuestionsForQuiz(quiz.id as string);
    const deadline = attemptDeadline(attempt, quiz);
    const view: AttemptInProgressView = {
      id: attempt.id as string,
      quizId: quiz.id as string,
      quizTitle: quiz.title,
      courseId: quiz.course.toString(),
      status: 'in_progress',
      questions: presentAttemptQuestions(questions, attempt),
      totalPoints: questions
        .filter((question) =>
          attempt.questionOrder.some(
            (questionId) => questionId.toString() === (question.id as string),
          ),
        )
        .reduce((total, question) => total + question.points, 0),
      timeLimitMinutes: quiz.timeLimitMinutes ?? null,
      passingScorePercent: quiz.passingScorePercent,
      startedAt: attempt.startedAt.toISOString(),
    };
    if (deadline !== null) {
      view.expiresAt = deadline.toISOString();
    }
    return view;
  }
  if (attempt.status === 'abandoned') {
    return toAttemptSummaryView(attempt, quiz.title, quiz.course.toString(), course.title);
  }
  const questions = await listQuestionsForQuiz(quiz.id as string);
  return buildAttemptReview(attempt, quiz, questions);
}

/** True when the error is a Mongoose optimistic-concurrency conflict. */
function isVersionError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'VersionError'
  );
}

/**
 * POST /attempts/:attemptId/submit — scores the student's answers
 * server-side and closes the attempt. A late submission is still
 * scored but closes as `expired`. The student is notified of the
 * pass/fail result (an auto-expired attempt that was never submitted
 * does not notify — there was no submission to report on).
 */
export async function submitAttempt(
  attemptId: string,
  studentId: string,
  input: SubmitAttemptInput,
): Promise<AttemptReviewView> {
  const attempt = await loadAttemptOrThrow(attemptId);
  if (attempt.student.toString() !== studentId) {
    throw notFoundError('Attempt');
  }
  if (attempt.status !== 'in_progress') {
    throw conflictError('This attempt is already closed');
  }
  const quiz = await loadQuizOrThrow(attempt.quiz.toString());
  const now = new Date();
  try {
    await scoreAndCloseAttempt(attempt, quiz, input.answers, now);
  } catch (error) {
    if (isVersionError(error)) {
      // A concurrent submit closed the attempt first. The sequential
      // path reports the same 409, so map the race loser to it.
      throw conflictError('This attempt is already closed');
    }
    throw error;
  }
  await notifyUser({
    userId: studentId,
    type: attempt.passed ? 'quiz_passed' : 'quiz_failed',
    title: attempt.passed
      ? `Quiz passed — ${quiz.title}`
      : `Quiz not passed — ${quiz.title}`,
    message: attempt.passed
      ? `You passed "${quiz.title}" with ${attempt.percentage}% (passing score ${quiz.passingScorePercent}%).`
      : `You scored ${attempt.percentage}% on "${quiz.title}" — the passing score is ${quiz.passingScorePercent}%. You can try again if attempts remain.`,
    courseId: quiz.course.toString(),
    quizId: quiz.id as string,
  });
  try {
    await recordQuizPassed(
      studentId,
      quiz.course.toString(),
      quiz.id as string,
      attempt.id as string,
      attempt.percentage,
      quiz.passingScorePercent,
    );
  } catch (error) {
    logger.warn(
      { error, studentId, quizId: quiz.id as string, attemptId: attempt.id as string },
      'Gamification award failed; quiz submit unaffected',
    );
  }
  const questions = await listQuestionsForQuiz(quiz.id as string);
  return buildAttemptReview(attempt, quiz, questions);
}

/** POST /attempts/:attemptId/abandon — the student gives up; the attempt does not count toward maxAttempts. */
export async function abandonAttempt(
  attemptId: string,
  studentId: string,
): Promise<AttemptSummaryView> {
  const attempt = await loadAttemptOrThrow(attemptId);
  if (attempt.student.toString() !== studentId) {
    throw notFoundError('Attempt');
  }
  if (attempt.status !== 'in_progress') {
    throw conflictError('This attempt is already closed');
  }
  const quiz = await loadQuizOrThrow(attempt.quiz.toString());
  const course = await loadCourseOrThrow(quiz.course.toString());
  attempt.status = 'abandoned';
  await saveAttempt(attempt);
  return toAttemptSummaryView(attempt, quiz.title, quiz.course.toString(), course.title);
}

/**
 * GET /quizzes/:quizId/attempts — instructor analytics: pass rate,
 * average score and per-question correct rates, plus the paginated
 * attempt roster with student names.
 */
export async function listQuizAttempts(
  quizId: string,
  viewer: QuizViewer,
  query: AttemptListQuery,
): Promise<QuizAnalyticsView> {
  const quiz = await loadQuizOrThrow(quizId);
  const course = await loadCourseOrThrow(quiz.course.toString());
  assertQuizOwnership(course, viewer);
  const pagination = buildPaginationParams(query.page, query.limit);
  const [attempts, totalAttempts, scoredAttempts] = await Promise.all([
    listAttemptsForQuiz(quiz.id as string, pagination.skip, pagination.limit),
    countAttemptsForQuiz(quiz.id as string),
    listScoredAttemptsForQuiz(quiz.id as string),
  ]);
  const submittedAttempts = scoredAttempts.length;
  const passedAttempts = scoredAttempts.filter((attempt) => attempt.passed).length;
  const passRate =
    submittedAttempts === 0 ? null : Math.round((passedAttempts / submittedAttempts) * 100);
  const averagePercentage =
    submittedAttempts === 0
      ? null
      : Math.round(
          scoredAttempts.reduce((total, attempt) => total + attempt.percentage, 0) /
            submittedAttempts,
        );
  const questions = await listQuestionsForQuiz(quiz.id as string);
  const questionStats: QuestionStatView[] = questions.map((question) => {
    const questionId = question.id as string;
    let answeredCount = 0;
    let correctCount = 0;
    for (const attempt of scoredAttempts) {
      const answer = attempt.answers.find(
        (storedAnswer) => storedAnswer.question.toString() === questionId,
      );
      if (answer !== undefined) {
        answeredCount += 1;
        if (answer.isCorrect) {
          correctCount += 1;
        }
      }
    }
    return {
      questionId,
      questionText: question.questionText,
      type: question.type,
      answeredCount,
      correctCount,
      correctRate: answeredCount === 0 ? null : Math.round((correctCount / answeredCount) * 100),
    };
  });
  const studentIds = [...new Set(attempts.map((attempt) => attempt.student.toString()))];
  const students = await UserModel.find({ _id: { $in: studentIds } })
    .select('name email')
    .lean()
    .exec();
  const studentById = new Map(
    students.map(
      (student) =>
        [
          student._id.toString(),
          { id: student._id.toString(), name: student.name, email: student.email },
        ] as const,
    ),
  );
  return {
    quiz: await buildQuizView(quiz),
    totalAttempts,
    submittedAttempts,
    passedAttempts,
    passRate,
    averagePercentage,
    questions: questionStats,
    attempts: attempts.map((attempt) =>
      toAttemptSummaryView(
        attempt,
        quiz.title,
        quiz.course.toString(),
        course.title,
        studentById.get(attempt.student.toString()),
      ),
    ),
    pagination: buildPaginationMeta(totalAttempts, pagination),
  };
}

/**
 * Deletes every quiz, question and attempt of a course. Used by the
 * course delete cascade (inside its transaction) — not exposed as an
 * endpoint. Attempts are deleted first so no attempt outlives its quiz.
 */
export async function deleteQuizzesForCourse(
  courseId: string,
  session: mongoose.ClientSession,
): Promise<void> {
  const quizzes = await listQuizzesForCourse(courseId);
  for (const quiz of quizzes) {
    await deleteAttemptsForQuiz(quiz.id as string, session);
    await deleteQuestionsForQuiz(quiz.id as string, session);
  }
  await deleteQuizRecordsForCourse(courseId, session);
}
