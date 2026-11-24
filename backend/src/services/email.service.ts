import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Abstraction over email delivery — providers are swapped without touching auth logic. */
export interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

/** Resend's send-email endpoint (plain fetch — no SDK dependency needed). */
const RESEND_API_URL = 'https://api.resend.com/emails';

/** How long a single Resend call may run before it is aborted. */
const RESEND_TIMEOUT_MS = 10_000;

/**
 * Fallback sender address used when EMAIL_FROM is not set. This is only
 * a placeholder: Resend requires a verified sender domain (or its
 * sandbox onboarding address) before real mail will deliver, so a
 * production deployment must set EMAIL_FROM to a verified address.
 */
const DEFAULT_SENDER_ADDRESS = 'noreply@dflearn.dev';

/** Display name shown as the email sender when EMAIL_FROM_NAME is not set. */
const DEFAULT_SENDER_NAME = 'DF Learn';

/**
 * Development provider: writes the email to the structured log instead of
 * sending it. Used when no real provider is configured. The
 * verification/reset link is logged so the flow can be exercised end to
 * end in development — never enable this in production.
 */
export class LogEmailProvider implements EmailProvider {
  async send(message: EmailMessage): Promise<void> {
    logger.info(
      { to: message.to, subject: message.subject },
      `Email (log provider — no real email sent): ${message.text}`,
    );
  }
}

/**
 * Resolves the sender address as "Name <address>". A configured address
 * already in display-name form ("Name <email>") is used as-is, so an
 * EMAIL_FROM set that way keeps working unchanged. The name comes from
 * EMAIL_FROM_NAME and defaults to DF Learn.
 */
function resolveSenderAddress(configuredFrom?: string, configuredName?: string): string {
  if (configuredFrom !== undefined && configuredFrom !== '') {
    if (configuredFrom.includes('<')) {
      return configuredFrom;
    }
    const senderName =
      configuredName !== undefined && configuredName !== '' ? configuredName : DEFAULT_SENDER_NAME;
    return `${senderName} <${configuredFrom}>`;
  }
  return `${DEFAULT_SENDER_NAME} <${DEFAULT_SENDER_ADDRESS}>`;
}

/**
 * Resend provider (free tier): POSTs the message to the Resend API with
 * the API key as a Bearer token. The key is sent only in the
 * Authorization header and is never logged.
 */
export class ResendEmailProvider implements EmailProvider {
  private readonly apiKey: string;
  private readonly fromAddress: string;

  constructor(apiKey: string, fromAddress?: string, fromName?: string) {
    this.apiKey = apiKey;
    this.fromAddress = resolveSenderAddress(fromAddress, fromName);
  }

  async send(message: EmailMessage): Promise<void> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
    try {
      const response = await fetch(RESEND_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.fromAddress,
          to: message.to,
          subject: message.subject,
          text: message.text,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        logger.warn(
          { httpStatus: response.status },
          'Resend email delivery failed',
        );
        throw new Error(
          `Resend email delivery failed with status ${response.status}`,
        );
      }
    } finally {
      clearTimeout(timeout);
    }
  }
}

/**
 * Returns the configured email provider. EMAIL_PROVIDER=resend selects
 * the Resend provider when EMAIL_API_KEY is also set; 'smtp' or 'gmail'
 * selects the SMTP provider when SMTP_USER and SMTP_PASS are both set;
 * anything else (unset, 'log', unknown, or a provider without its
 * credentials) fails closed to the log provider with a warning, never
 * to silence.
 */
export function getEmailProvider(): EmailProvider {
  const configuredProvider = env.EMAIL_PROVIDER;
  if (configuredProvider === 'resend') {
    if (env.EMAIL_API_KEY !== undefined && env.EMAIL_API_KEY !== '') {
      return new ResendEmailProvider(env.EMAIL_API_KEY, env.EMAIL_FROM, env.EMAIL_FROM_NAME);
    }
    logger.warn(
      'EMAIL_PROVIDER is resend but EMAIL_API_KEY is not set — falling back to the log provider',
    );
    return new LogEmailProvider();
  }
  if (configuredProvider === 'smtp' || configuredProvider === 'gmail') {
    if (
      env.SMTP_USER !== undefined &&
      env.SMTP_USER !== '' &&
      env.SMTP_PASS !== undefined &&
      env.SMTP_PASS !== ''
    ) {
      return new SmtpEmailProvider({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        fromAddress: resolveSenderAddress(env.EMAIL_FROM, env.EMAIL_FROM_NAME),
      });
    }
    logger.warn(
      'EMAIL_PROVIDER is smtp but SMTP_USER or SMTP_PASS is not set — falling back to the log provider',
    );
    return new LogEmailProvider();
  }
  if (configuredProvider !== undefined && configuredProvider !== 'log') {
    logger.warn(
      { provider: configuredProvider },
      'Unknown EMAIL_PROVIDER — falling back to the log provider',
    );
  }
  return new LogEmailProvider();
}

/** Configuration for the SMTP provider, resolved from the environment. */
export interface SmtpConfig {
  host: string;
  port: string;
  secure: string;
  user: string;
  pass: string;
  fromAddress: string;
}

/** Default SMTP port for implicit TLS (port 465). */
const DEFAULT_SMTP_PORT = 465;

/**
 * Parses the configured SMTP port, falling back to the implicit-TLS
 * default when the value is not a valid port number.
 */
function parseSmtpPort(configuredPort: string): number {
  const parsedPort = Number(configuredPort);
  if (Number.isNaN(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    return DEFAULT_SMTP_PORT;
  }
  return parsedPort;
}

/**
 * Parses the configured SMTP secure flag — only the literal 'false'
 * disables implicit TLS (port 587 then uses STARTTLS).
 */
function parseSmtpSecure(configuredSecure: string): boolean {
  return configuredSecure !== 'false';
}

/**
 * Generic SMTP provider (Gmail). Uses nodemailer with implicit TLS on
 * port 465 by default, or STARTTLS on port 587 when SMTP_SECURE is
 * 'false'. SMTP_PASS must be a Gmail app password (16 characters,
 * spaces removed) — never the Gmail login password. Credentials are
 * passed to the transport only and are never logged.
 */
export class SmtpEmailProvider implements EmailProvider {
  private readonly transporter: Transporter;
  private readonly fromAddress: string;

  constructor(config: SmtpConfig) {
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: parseSmtpPort(config.port),
      secure: parseSmtpSecure(config.secure),
      auth: {
        user: config.user,
        pass: config.pass,
      },
    });
    this.fromAddress = config.fromAddress;
  }

  async send(message: EmailMessage): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to: message.to,
        subject: message.subject,
        text: message.text,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'unknown error';
      logger.warn({ error: errorMessage }, 'SMTP email delivery failed');
      throw new Error('SMTP email delivery failed');
    }
  }
}

/** Verification email with the frontend link the user clicks to verify. */
export function buildVerificationEmail(
  recipientName: string,
  recipientEmail: string,
  rawToken: string,
): EmailMessage {
  const verificationUrl = `${env.FRONTEND_URL}/auth/verify-email?token=${rawToken}`;
  return {
    to: recipientEmail,
    subject: 'Verify your DF Learn account',
    text: `Hi ${recipientName}, welcome to DF Learn. Verify your email by opening this link (valid for 24 hours): ${verificationUrl}`,
  };
}

/** Password reset email with the frontend link the user clicks to reset. */
export function buildPasswordResetEmail(
  recipientName: string,
  recipientEmail: string,
  rawToken: string,
): EmailMessage {
  const resetUrl = `${env.FRONTEND_URL}/auth/reset-password?token=${rawToken}`;
  return {
    to: recipientEmail,
    subject: 'Reset your DF Learn password',
    text: `Hi ${recipientName}, you asked to reset your DF Learn password. Open this link to choose a new one (valid for 1 hour, single use): ${resetUrl}. If you did not ask for this, you can ignore this email.`,
  };
}
