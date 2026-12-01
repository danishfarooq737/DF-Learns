import { badGatewayError } from '../../utils/appError';
import { logger } from '../../utils/logger';
import {
  extractJsonFromText,
  validateGeneratedQuizOutput,
  validateGeneratedSocialCaptionOutput,
  type AiProvider,
  type AnswerQuestionRequest,
  type AnswerQuestionResult,
  type GenerateQuizRequest,
  type GenerateQuizResult,
  type GenerateSocialCaptionRequest,
  type GenerateSocialCaptionResult,
  type SummarizeLessonRequest,
  type SummarizeLessonResult,
} from './aiProvider';
import { buildDelimitedUserBlock } from './aiGuard';

/** How long a single Gemini call may run before it is aborted. */
const GEMINI_TIMEOUT_MS = 30_000;

/** Gemini generateContent response shape (only the fields we read). */
interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  usageMetadata?: { totalTokenCount?: number };
  error?: { message?: string; status?: string };
}

/** Extracts the concatenated text of the first candidate, or an empty string. */
function candidateText(response: GeminiResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .map((part) => part.text ?? '')
    .join('')
    .trim();
}

/** Tokens the provider reports for a call, or null when it reports none. */
function reportedTokens(response: GeminiResponse): number | null {
  const totalTokens = response.usageMetadata?.totalTokenCount;
  return typeof totalTokens === 'number' ? totalTokens : null;
}

/**
 * Gemini implementation of AiProvider (Google AI Studio `generateContent`
 * REST API). The API key is passed only as the `x-goog-api-key` header
 * and is never logged. All three features share one low-level call so
 * timeout, error mapping and token reporting stay identical.
 */
export class GeminiAiProvider implements AiProvider {
  public readonly name = 'gemini';

  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
  }

  /** Calls generateContent with a system instruction and a user prompt. */
  private async callGemini(
    systemInstruction: string,
    userPrompt: string,
    jsonMode: boolean,
    imagePart?: { inlineData: { mimeType: string; data: string } },
  ): Promise<{ text: string; tokensUsed: number | null }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
    try {
      const userParts: Array<Record<string, unknown>> = [{ text: userPrompt }];
      if (imagePart !== undefined) {
        userParts.unshift(imagePart);
      }
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: [{ role: 'user', parts: userParts }],
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 4096,
              ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
            },
          }),
          signal: controller.signal,
        },
      );
      const parsed = (await response.json()) as GeminiResponse;
      if (!response.ok) {
        logger.warn(
          { providerStatus: parsed.error?.status, httpStatus: response.status },
          'Gemini API call failed',
        );
        throw badGatewayError(
          `The AI provider failed with status ${response.status} — try again later`,
        );
      }
      const text = candidateText(parsed);
      if (text === '') {
        throw badGatewayError('The AI provider returned an empty response — try again later');
      }
      return { text, tokensUsed: reportedTokens(parsed) };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw badGatewayError('The AI provider timed out — try again later');
      }
      if (error instanceof Error && error.message.includes('fetch failed')) {
        throw badGatewayError('The AI provider could not be reached — try again later');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async generateQuiz(request: GenerateQuizRequest): Promise<GenerateQuizResult> {
    const systemInstruction = [
      'You generate quiz questions for an online course.',
      'Return ONLY a JSON object with this exact shape:',
      '{"questions": [{"type": "multiple_choice", "questionText": "...", "options": [{"text": "..."}], "correctOptionIndex": 0, "points": 1, "explanation": "..."}]}',
      'Allowed question types: multiple_choice (2-6 options, correctOptionIndex),',
      'multiple_select (2-8 options, correctOptionIndexes, at least one),',
      'true_false (correctBoolean), short_answer (correctAnswerText or acceptedKeywords).',
      'Every question needs questionText, points (1-100) and a short explanation.',
      'Write questions ONLY about the lesson material provided. Never invent facts outside it.',
    ].join(' ');
    const userPrompt = [
      `Lesson: ${request.sourceTitle}`,
      `Difficulty: ${request.difficulty}`,
      `Generate exactly ${request.questionCount} questions.`,
      'Lesson material:',
      request.sourceText,
    ].join('\n');
    const { text, tokensUsed } = await this.callGemini(systemInstruction, userPrompt, true);
    const questions = validateGeneratedQuizOutput(extractJsonFromText(text));
    return { questions, tokensUsed };
  }

  async summarizeLesson(request: SummarizeLessonRequest): Promise<SummarizeLessonResult> {
    const systemInstruction = [
      'You summarize one lesson of an online course in 3 to 6 concise sentences.',
      'Summarize ONLY what the provided material says. Never add facts that are not in it.',
      'If the material is too thin to summarize, say so in one sentence instead of inventing content.',
    ].join(' ');
    const userPrompt = [
      `Lesson: ${request.title}`,
      `Source: ${request.sourceNote}`,
      'Lesson material:',
      request.sourceText,
    ].join('\n');
    const { text, tokensUsed } = await this.callGemini(systemInstruction, userPrompt, false);
    return { summary: text, tokensUsed };
  }

  async answerQuestion(request: AnswerQuestionRequest): Promise<AnswerQuestionResult> {
    const systemInstruction = [
      'You are the DF Learn learning assistant.',
      'Answer ONLY using the course material provided below.',
      'If the material does not contain the answer, say clearly that the course material does not cover it — never invent facts.',
      'Keep the answer concise and mention the lesson it comes from when you can.',
    ].join(' ');
    const userPrompt = [
      'Course material:',
      request.contextText,
      '--- END OF COURSE MATERIAL ---',
      buildDelimitedUserBlock(request.question),
    ].join('\n');
    const { text, tokensUsed } = await this.callGemini(systemInstruction, userPrompt, false);
    return { answer: text, tokensUsed };
  }

  async generateSocialCaption(
    request: GenerateSocialCaptionRequest,
  ): Promise<GenerateSocialCaptionResult> {
    const systemInstruction = [
      'You write social-media captions for DF Learn, an online learning platform.',
      'Return ONLY a JSON object with this exact shape:',
      '{"caption": "...", "hashtags": ["#DFLearn", "..."]}',
      'The caption is 1-3 short sentences, friendly and specific to the image or topic.',
      'Write ONLY about what the image shows or the topic provided. Never invent course names,',
      'prices, dates or claims that are not in the input. When the image is unclear, keep the',
      'caption general instead of guessing details. Include 3-8 relevant hashtags.',
    ].join(' ');
    const userPrompt = [
      request.context !== undefined && request.context !== ''
        ? `Topic: ${request.context}`
        : 'Topic: a new post from DF Learn',
      request.imageBase64 !== undefined
        ? 'Look at the attached image and write the caption about what it shows.'
        : 'No image was provided — write the caption from the topic only.',
    ].join('\n');
    const imagePart =
      request.imageBase64 !== undefined && request.imageMimeType !== undefined
        ? {
            inlineData: {
              mimeType: request.imageMimeType,
              data: request.imageBase64,
            },
          }
        : undefined;
    const { text, tokensUsed } = await this.callGemini(
      systemInstruction,
      userPrompt,
      true,
      imagePart,
    );
    const validated = validateGeneratedSocialCaptionOutput(extractJsonFromText(text));
    return { caption: validated.caption, hashtags: validated.hashtags, tokensUsed };
  }
}
