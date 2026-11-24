import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../config/env';
import {
  buildVerificationEmail,
  getEmailProvider,
  LogEmailProvider,
  ResendEmailProvider,
  SmtpEmailProvider,
} from '../services/email.service';

/**
 * Email provider tests. The provider is selected from the env singleton,
 * so each test sets the EMAIL_* / SMTP_* fields it needs and restores
 * them afterwards. The Resend tests stub the global fetch, and the SMTP
 * tests stub nodemailer — no real HTTP call or SMTP connection is ever
 * made.
 */

/** Nodemailer is mocked so no real SMTP connection is ever opened. */
const { sendMailMock, createTransportMock } = vi.hoisted(() => {
  return {
    sendMailMock: vi.fn(),
    createTransportMock: vi.fn(),
  };
});

vi.mock('nodemailer', () => ({
  default: {
    createTransport: createTransportMock,
  },
}));

const originalProvider = env.EMAIL_PROVIDER;
const originalApiKey = env.EMAIL_API_KEY;
const originalFrom = env.EMAIL_FROM;
const originalFromName = env.EMAIL_FROM_NAME;
const originalSmtpHost = env.SMTP_HOST;
const originalSmtpPort = env.SMTP_PORT;
const originalSmtpSecure = env.SMTP_SECURE;
const originalSmtpUser = env.SMTP_USER;
const originalSmtpPass = env.SMTP_PASS;

const fetchMock = vi.fn();

function restoreEmailEnv(): void {
  env.EMAIL_PROVIDER = originalProvider;
  env.EMAIL_API_KEY = originalApiKey;
  env.EMAIL_FROM = originalFrom;
  env.EMAIL_FROM_NAME = originalFromName;
  env.SMTP_HOST = originalSmtpHost;
  env.SMTP_PORT = originalSmtpPort;
  env.SMTP_SECURE = originalSmtpSecure;
  env.SMTP_USER = originalSmtpUser;
  env.SMTP_PASS = originalSmtpPass;
}

function readFetchCall(): {
  url: unknown;
  init: RequestInit & { headers: Record<string, string> };
} {
  const firstCall = fetchMock.mock.calls[0] as unknown[];
  const url = firstCall[0];
  const init = firstCall[1] as RequestInit & {
    headers: Record<string, string>;
  };
  return { url, init };
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200 } as Response);
  vi.stubGlobal('fetch', fetchMock);
  sendMailMock.mockReset();
  sendMailMock.mockResolvedValue({ messageId: 'test-message-id' });
  createTransportMock.mockReset();
  createTransportMock.mockReturnValue({ sendMail: sendMailMock });
});

afterEach(() => {
  vi.unstubAllGlobals();
  restoreEmailEnv();
});

describe('getEmailProvider', () => {
  it('returns the log provider when EMAIL_PROVIDER is unset', () => {
    env.EMAIL_PROVIDER = undefined;

    expect(getEmailProvider()).toBeInstanceOf(LogEmailProvider);
  });

  it('returns the log provider when EMAIL_PROVIDER is log', () => {
    env.EMAIL_PROVIDER = 'log';

    expect(getEmailProvider()).toBeInstanceOf(LogEmailProvider);
  });

  it('falls back to the log provider for an unknown EMAIL_PROVIDER', () => {
    env.EMAIL_PROVIDER = 'sendgrid';

    expect(getEmailProvider()).toBeInstanceOf(LogEmailProvider);
  });

  it('falls back to the log provider when resend has no API key', () => {
    env.EMAIL_PROVIDER = 'resend';
    env.EMAIL_API_KEY = undefined;

    expect(getEmailProvider()).toBeInstanceOf(LogEmailProvider);
  });

  it('returns the Resend provider when resend is configured with a key', () => {
    env.EMAIL_PROVIDER = 'resend';
    env.EMAIL_API_KEY = 'test-resend-key';

    expect(getEmailProvider()).toBeInstanceOf(ResendEmailProvider);
  });

  it('returns the SMTP provider when smtp is configured with credentials', () => {
    env.EMAIL_PROVIDER = 'smtp';
    env.SMTP_USER = 'sender@gmail.com';
    env.SMTP_PASS = 'test-app-password';

    expect(getEmailProvider()).toBeInstanceOf(SmtpEmailProvider);
  });

  it("returns the SMTP provider for the 'gmail' alias with credentials", () => {
    env.EMAIL_PROVIDER = 'gmail';
    env.SMTP_USER = 'sender@gmail.com';
    env.SMTP_PASS = 'test-app-password';

    expect(getEmailProvider()).toBeInstanceOf(SmtpEmailProvider);
  });

  it('falls back to the log provider when smtp has no SMTP_USER', () => {
    env.EMAIL_PROVIDER = 'smtp';
    env.SMTP_USER = undefined;
    env.SMTP_PASS = 'test-app-password';

    expect(getEmailProvider()).toBeInstanceOf(LogEmailProvider);
  });

  it('falls back to the log provider when smtp has no SMTP_PASS', () => {
    env.EMAIL_PROVIDER = 'smtp';
    env.SMTP_USER = 'sender@gmail.com';
    env.SMTP_PASS = undefined;

    expect(getEmailProvider()).toBeInstanceOf(LogEmailProvider);
  });
});

describe('ResendEmailProvider', () => {
  it('posts the exact Resend request shape with the configured sender', async () => {
    const provider = new ResendEmailProvider(
      'test-resend-key',
      'verified@example.com',
    );

    await provider.send({
      to: 'student@example.com',
      subject: 'Verify your DF Learn account',
      text: 'Hi Ada, verify here: https://example.com/verify?token=abc',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const { url, init } = readFetchCall();
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer test-resend-key');
    expect(init.headers['Content-Type']).toBe('application/json');
    const requestBody = JSON.parse(String(init.body)) as Record<string, string>;
    expect(requestBody).toEqual({
      from: 'DF Learn <verified@example.com>',
      to: 'student@example.com',
      subject: 'Verify your DF Learn account',
      text: 'Hi Ada, verify here: https://example.com/verify?token=abc',
    });
  });

  it('uses the placeholder sender when no sender address is configured', async () => {
    const provider = new ResendEmailProvider('test-resend-key');

    await provider.send({
      to: 'student@example.com',
      subject: 'Hello',
      text: 'Hi there',
    });

    const { init } = readFetchCall();
    const requestBody = JSON.parse(String(init.body)) as Record<string, string>;
    expect(requestBody.from).toBe('DF Learn <noreply@dflearn.dev>');
  });

  it('uses a custom sender name from the constructor', async () => {
    const provider = new ResendEmailProvider('test-key', 'hello@example.com', 'My LMS');

    await provider.send({
      to: 'student@example.com',
      subject: 'Hello',
      text: 'Hi there',
    });

    const { init } = readFetchCall();
    const requestBody = JSON.parse(String(init.body)) as Record<string, string>;
    expect(requestBody.from).toBe('My LMS <hello@example.com>');
  });

  it('uses EMAIL_FROM from the environment via getEmailProvider', async () => {
    env.EMAIL_PROVIDER = 'resend';
    env.EMAIL_API_KEY = 'test-resend-key';
    env.EMAIL_FROM = 'hello@example.com';
    const provider = getEmailProvider();

    await provider.send({
      to: 'student@example.com',
      subject: 'Hello',
      text: 'Hi there',
    });

    const { init } = readFetchCall();
    const requestBody = JSON.parse(String(init.body)) as Record<string, string>;
    expect(requestBody.from).toBe('DF Learn <hello@example.com>');
  });

  it('throws when Resend answers with a non-2xx status', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 401 } as Response);
    const provider = new ResendEmailProvider('test-resend-key');

    await expect(
      provider.send({
        to: 'student@example.com',
        subject: 'Hello',
        text: 'Hi there',
      }),
    ).rejects.toThrow('Resend email delivery failed with status 401');
  });
});

describe('SmtpEmailProvider', () => {
  function readTransportConfig(): Record<string, unknown> {
    const firstCall = createTransportMock.mock.calls[0];
    if (firstCall === undefined) {
      throw new Error('createTransport was not called');
    }
    return firstCall[0] as Record<string, unknown>;
  }

  function buildSmtpProvider(
    overrides: Partial<{
      host: string;
      port: string;
      secure: string;
      user: string;
      pass: string;
      fromAddress: string;
    }> = {},
  ): SmtpEmailProvider {
    return new SmtpEmailProvider({
      host: overrides.host ?? 'smtp.gmail.com',
      port: overrides.port ?? '465',
      secure: overrides.secure ?? 'true',
      user: overrides.user ?? 'sender@gmail.com',
      pass: overrides.pass ?? 'test-app-password',
      fromAddress: overrides.fromAddress ?? 'sender@gmail.com',
    });
  }

  it('creates the transport with the Gmail defaults (port 465, implicit TLS)', () => {
    buildSmtpProvider();

    expect(createTransportMock).toHaveBeenCalledTimes(1);
    const transportConfig = readTransportConfig();
    expect(transportConfig.host).toBe('smtp.gmail.com');
    expect(transportConfig.port).toBe(465);
    expect(transportConfig.secure).toBe(true);
    expect(transportConfig.auth).toEqual({
      user: 'sender@gmail.com',
      pass: 'test-app-password',
    });
  });

  it('uses STARTTLS when port 587 and secure is false', () => {
    buildSmtpProvider({ port: '587', secure: 'false' });

    const transportConfig = readTransportConfig();
    expect(transportConfig.port).toBe(587);
    expect(transportConfig.secure).toBe(false);
  });

  it('falls back to port 465 when the configured port is not a number', () => {
    buildSmtpProvider({ port: 'not-a-port' });

    const transportConfig = readTransportConfig();
    expect(transportConfig.port).toBe(465);
  });

  it('sends the message with the configured sender, recipient, subject and text', async () => {
    const provider = buildSmtpProvider({ fromAddress: 'sender@gmail.com' });

    await provider.send({
      to: 'student@example.com',
      subject: 'Verify your DF Learn account',
      text: 'Hi Ada, verify here: https://example.com/verify?token=abc',
    });

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock).toHaveBeenCalledWith({
      from: 'sender@gmail.com',
      to: 'student@example.com',
      subject: 'Verify your DF Learn account',
      text: 'Hi Ada, verify here: https://example.com/verify?token=abc',
    });
  });

  it('uses EMAIL_FROM from the environment via getEmailProvider', async () => {
    env.EMAIL_PROVIDER = 'smtp';
    env.SMTP_USER = 'sender@gmail.com';
    env.SMTP_PASS = 'test-app-password';
    env.EMAIL_FROM = 'hello@example.com';
    const provider = getEmailProvider();

    await provider.send({
      to: 'student@example.com',
      subject: 'Hello',
      text: 'Hi there',
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'DF Learn <hello@example.com>' }),
    );
  });

  it('uses a custom sender name from EMAIL_FROM_NAME', async () => {
    env.EMAIL_PROVIDER = 'smtp';
    env.SMTP_USER = 'sender@gmail.com';
    env.SMTP_PASS = 'test-app-password';
    env.EMAIL_FROM = 'hello@example.com';
    env.EMAIL_FROM_NAME = 'My LMS';
    const provider = getEmailProvider();

    await provider.send({
      to: 'student@example.com',
      subject: 'Hello',
      text: 'Hi there',
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'My LMS <hello@example.com>' }),
    );
  });

  it('uses an EMAIL_FROM already in display-name form as-is', async () => {
    env.EMAIL_PROVIDER = 'smtp';
    env.SMTP_USER = 'sender@gmail.com';
    env.SMTP_PASS = 'test-app-password';
    env.EMAIL_FROM = 'DF Learn <hello@example.com>';
    env.EMAIL_FROM_NAME = 'Something Else';
    const provider = getEmailProvider();

    await provider.send({
      to: 'student@example.com',
      subject: 'Hello',
      text: 'Hi there',
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'DF Learn <hello@example.com>' }),
    );
  });

  it('uses the placeholder sender when EMAIL_FROM is not set', async () => {
    env.EMAIL_PROVIDER = 'smtp';
    env.SMTP_USER = 'sender@gmail.com';
    env.SMTP_PASS = 'test-app-password';
    env.EMAIL_FROM = undefined;
    const provider = getEmailProvider();

    await provider.send({
      to: 'student@example.com',
      subject: 'Hello',
      text: 'Hi there',
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'DF Learn <noreply@dflearn.dev>' }),
    );
  });

  it('throws a clear error when the transport rejects', async () => {
    sendMailMock.mockRejectedValueOnce(new Error('535 bad credentials'));
    const provider = buildSmtpProvider();

    await expect(
      provider.send({
        to: 'student@example.com',
        subject: 'Hello',
        text: 'Hi there',
      }),
    ).rejects.toThrow('SMTP email delivery failed');
  });
});

describe('buildVerificationEmail', () => {
  it('builds the verification message with the frontend link', () => {
    const message = buildVerificationEmail(
      'Ada',
      'ada@example.com',
      'raw-token-value',
    );

    expect(message.to).toBe('ada@example.com');
    expect(message.subject).toBe('Verify your DF Learn account');
    expect(message.text).toContain(
      '/auth/verify-email?token=raw-token-value',
    );
  });
});
