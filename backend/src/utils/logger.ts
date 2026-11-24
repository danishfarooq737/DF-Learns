import pino from 'pino';

const nodeEnv = process.env.NODE_ENV ?? 'development';
const logLevel = process.env.LOG_LEVEL ?? (nodeEnv === 'production' ? 'info' : 'debug');

/**
 * Structured JSON logger. Authorization headers and cookies are redacted
 * so secrets never land in logs. In development the output is piped
 * through pino-pretty for readability; in production it stays JSON.
 */
export const logger = pino({
  level: nodeEnv === 'test' ? 'silent' : logLevel,
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'authorization', 'password'],
    censor: '[REDACTED]',
  },
  ...(nodeEnv !== 'production' && nodeEnv !== 'test'
    ? {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, singleLine: true },
        },
      }
    : {}),
});

/** Creates a child logger bound to one request, so every log line from a request carries its ID. */
export function createRequestLogger(requestId: string): pino.Logger {
  return logger.child({ requestId });
}
