import { env, type AppEnv } from '../../config/env';
import { logger } from '../../utils/logger';
import type { AiProvider } from './aiProvider';
import { GeminiAiProvider } from './geminiProvider';
import { StubAiProvider } from './stubAiProvider';

/**
 * Resolves the configured AI provider from the environment.
 *
 * - `AI_PROVIDER=stub` — the deterministic test provider. Only allowed
 *   when NODE_ENV is "test"; anything else refuses to build it, so stub
 *   content can never leak into a real deployment.
 * - `AI_PROVIDER=gemini` (default) — the real Gemini provider. Returns
 *   null when no `AI_API_KEY` is configured; callers turn that into a
 *   503 AI_NOT_CONFIGURED instead of inventing content.
 * - Any other value — unknown provider: warn and return null (fail closed).
 *
 * `envOverride` exists only so tests can exercise the resolution logic
 * without mutating the process environment.
 */
export function getAiProvider(envOverride?: Partial<AppEnv>): AiProvider | null {
  const providerName = envOverride?.AI_PROVIDER ?? env.AI_PROVIDER;
  const nodeEnv = envOverride?.NODE_ENV ?? env.NODE_ENV;

  if (providerName === 'stub') {
    if (nodeEnv !== 'test') {
      logger.error('AI_PROVIDER=stub is only allowed in test environments');
      return null;
    }
    return new StubAiProvider();
  }

  if (providerName === 'gemini') {
    const apiKey = envOverride?.AI_API_KEY ?? env.AI_API_KEY;
    if (apiKey === undefined || apiKey === '') {
      return null;
    }
    const model = envOverride?.AI_MODEL ?? env.AI_MODEL;
    return new GeminiAiProvider(apiKey, model);
  }

  logger.warn({ providerName }, 'Unknown AI_PROVIDER — AI features are disabled');
  return null;
}
