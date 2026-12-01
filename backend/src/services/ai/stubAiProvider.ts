import type {
  AiProvider,
  AnswerQuestionRequest,
  AnswerQuestionResult,
  GenerateQuizRequest,
  GenerateQuizResult,
  GenerateSocialCaptionRequest,
  GenerateSocialCaptionResult,
  SummarizeLessonRequest,
  SummarizeLessonResult,
} from './aiProvider';
import type { CreateQuestionInput } from '../../modules/quizzes/quiz.validators';

/**
 * Deterministic test-only AI provider. It never calls the network and
 * returns fixed, schema-valid content derived from the request inputs,
 * so tests can exercise validation, gating, caching and rate limits
 * without a real API key. It must never be used outside tests — the
 * factory refuses to build it when NODE_ENV is not "test".
 */
export class StubAiProvider implements AiProvider {
  public readonly name = 'stub';

  async generateQuiz(request: GenerateQuizRequest): Promise<GenerateQuizResult> {
    const questions: CreateQuestionInput[] = [];
    for (let index = 0; index < request.questionCount; index += 1) {
      questions.push({
        type: 'multiple_choice',
        questionText: `Stub question ${index + 1} about "${request.sourceTitle}" (${request.difficulty})`,
        options: [
          { text: request.sourceTitle },
          { text: 'An unrelated topic' },
          { text: 'Something not covered here' },
        ],
        correctOptionIndex: 0,
        points: 1,
        explanation: 'Stub answer: the lesson title is the correct option.',
      });
    }
    return { questions, tokensUsed: 100 };
  }

  async summarizeLesson(request: SummarizeLessonRequest): Promise<SummarizeLessonResult> {
    const excerpt = request.sourceText.slice(0, 120);
    return {
      summary: `Stub summary of "${request.title}": ${excerpt}`,
      tokensUsed: 50,
    };
  }

  async answerQuestion(request: AnswerQuestionRequest): Promise<AnswerQuestionResult> {
    const firstCourse = request.courseTitles[0] ?? 'your course';
    return {
      answer: `Based on the course "${firstCourse}", here is what the material says: ${request.question} — see the lessons listed as sources below.`,
      tokensUsed: 75,
    };
  }

  async generateSocialCaption(
    request: GenerateSocialCaptionRequest,
  ): Promise<GenerateSocialCaptionResult> {
    const topic =
      request.context !== undefined && request.context !== ''
        ? request.context
        : 'learning with DF Learn';
    return {
      caption: `Stub caption about ${topic}. Learn something new today with DF Learn!`,
      hashtags: ['#DFLearn', '#OnlineLearning', '#LearnWithUs'],
      tokensUsed: 40,
    };
  }
}
