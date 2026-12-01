import { z } from 'zod';
import { aiInvalidResponseError } from '../../utils/appError';
import { createQuestionSchema, type CreateQuestionInput } from '../../modules/quizzes/quiz.validators';

/** Difficulty levels an AI-generated quiz can target (same scale as courses). */
export const AI_QUIZ_DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;

export type AiQuizDifficulty = (typeof AI_QUIZ_DIFFICULTIES)[number];

export interface GenerateQuizRequest {
  sourceTitle: string;
  sourceText: string;
  questionCount: number;
  difficulty: AiQuizDifficulty;
}

export interface GenerateQuizResult {
  questions: CreateQuestionInput[];
  /** Tokens the provider reports for this call, or null when it reports none. Never fabricated. */
  tokensUsed: number | null;
}

export interface SummarizeLessonRequest {
  title: string;
  sourceText: string;
  /** Explains what the source text is (e.g. full lesson text vs title+description only). */
  sourceNote: string;
}

export interface SummarizeLessonResult {
  summary: string;
  tokensUsed: number | null;
}

export interface AnswerQuestionRequest {
  question: string;
  /** The grounded course material the answer must come from (already truncated). */
  contextText: string;
  courseTitles: string[];
}

export interface AnswerQuestionResult {
  answer: string;
  tokensUsed: number | null;
}

export interface GenerateSocialCaptionRequest {
  /** What the post is about (course title, topic, announcement). */
  context?: string;
  /** Raw base64 image bytes (no data-URL prefix), when the admin uploaded a picture. */
  imageBase64?: string;
  /** MIME type of the uploaded image, e.g. image/jpeg. */
  imageMimeType?: string;
}

export interface GenerateSocialCaptionResult {
  caption: string;
  hashtags: string[];
  tokensUsed: number | null;
}

/**
 * Provider-agnostic AI interface (brief §6F). The rest of the app only
 * ever talks to this interface — swapping providers never touches the
 * services. Implementations must never invent content: when a provider
 * cannot answer, it throws instead of returning fabricated text.
 */
export interface AiProvider {
  /** Human-readable provider name, stored with generated content for transparency. */
  readonly name: string;
  generateQuiz(request: GenerateQuizRequest): Promise<GenerateQuizResult>;
  summarizeLesson(request: SummarizeLessonRequest): Promise<SummarizeLessonResult>;
  answerQuestion(request: AnswerQuestionRequest): Promise<AnswerQuestionResult>;
  /**
   * Writes a social-media caption + hashtags for a post. When an image
   * is supplied, a multimodal provider looks at it; a text-only
   * provider captions from the context alone and says so in the caption
   * only by sticking to the context (never inventing image details).
   */
  generateSocialCaption(
    request: GenerateSocialCaptionRequest,
  ): Promise<GenerateSocialCaptionResult>;
}

/**
 * Strict schema for a provider's quiz-generation output. The provider
 * must return exactly `{ "questions": [...] }` where every question
 * passes the SAME validation as an instructor-written question
 * (createQuestionSchema) — malformed output is rejected, never stored.
 */
const generatedQuizOutputSchema = z
  .object({
    questions: z.array(createQuestionSchema).min(1).max(10),
  })
  .strict();

/**
 * Validates raw provider output for quiz generation. Returns the typed
 * questions on success; throws a 502 AI_INVALID_RESPONSE on any
 * deviation (wrong shape, unknown question type, out-of-range correct
 * index, missing correct answer, …). The raw output is never logged in
 * full — only the first validation issue messages are reported.
 */
export function validateGeneratedQuizOutput(rawOutput: unknown): CreateQuestionInput[] {
  const result = generatedQuizOutputSchema.safeParse(rawOutput);
  if (!result.success) {
    const issueMessages = result.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw aiInvalidResponseError({ issues: issueMessages });
  }
  return result.data.questions;
}

/** Strict schema for a provider's social-caption output. */
const generatedSocialCaptionOutputSchema = z
  .object({
    caption: z.string().trim().min(1).max(2200),
    hashtags: z
      .array(z.string().trim().min(1).max(50))
      .max(30)
      .default([]),
  })
  .strict();

export type GeneratedSocialCaptionOutput = z.infer<
  typeof generatedSocialCaptionOutputSchema
>;

/**
 * Validates raw provider output for social captions. Hashtags are
 * normalised to a leading `#` (a provider returning "DFLearn" becomes
 * "#DFLearn"). Throws a 502 AI_INVALID_RESPONSE on malformed output.
 */
export function validateGeneratedSocialCaptionOutput(
  rawOutput: unknown,
): GeneratedSocialCaptionOutput {
  const result = generatedSocialCaptionOutputSchema.safeParse(rawOutput);
  if (!result.success) {
    const issueMessages = result.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw aiInvalidResponseError({ issues: issueMessages });
  }
  return {
    caption: result.data.caption,
    hashtags: result.data.hashtags.map((hashtag) =>
      hashtag.startsWith('#') ? hashtag : `#${hashtag}`,
    ),
  };
}

/** Extracts a JSON value from provider text, tolerating ```json fences. */
export function extractJsonFromText(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)\s*```/.exec(trimmed);
  const candidate = fenceMatch?.[1] !== undefined ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      throw aiInvalidResponseError({ reason: 'Provider output was not valid JSON' });
    }
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as unknown;
  }
}
