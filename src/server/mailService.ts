import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface MailTransport {
  send(message: MailMessage): Promise<void>;
}

export class MailNotConfiguredError extends Error {
  readonly status = 503;
  constructor(message = 'Mail delivery not configured') {
    super(message);
    this.name = 'MailNotConfiguredError';
  }
}

export class MailDeliveryError extends Error {
  readonly status = 502;
  constructor(message = 'Failed to deliver email') {
    super(message);
    this.name = 'MailDeliveryError';
  }
}

export interface MailServiceConfig {
  transport?: MailTransport;
  resendApiKey?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string;
  mailFrom?: string;
  devOtpLog?: boolean;
  nodeEnv?: string;
  fetcher?: typeof fetch;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildOtpEmailMessage(input: {
  to: string;
  code: string;
  expiresMinutes: number;
}): MailMessage {
  const safeCode = escapeHtml(input.code);
  const mins = input.expiresMinutes;
  const subject = `[LaunchCraft] Your sign-in code: ${input.code} / 您的登录验证码`;
  const text = [
    `LaunchCraft Studio Verification Code / 登录验证码: ${input.code}`,
    '',
    `This 6-digit code expires in ${mins} minutes. Do not share it with anyone.`,
    `该 6 位验证码将在 ${mins} 分钟后失效，请勿向他人泄露。`,
    '',
    'If you did not request this email, you can safely ignore it.',
    '如果这不是您的操作，请忽略此邮件。',
  ].join('\n');

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;">
    <div style="font-size:16px;font-weight:700;letter-spacing:-0.01em;margin-bottom:16px;">LaunchCraft Studio</div>
    <p style="margin:0 0 8px;font-size:14px;color:#334155;">Use this verification code to sign in to LaunchCraft:</p>
    <p style="margin:0 0 20px;font-size:13px;color:#64748b;">请使用以下 6 位验证码登录 LaunchCraft：</p>
    <div style="background:#f1f5f9;border-radius:8px;padding:16px;text-align:center;font-size:32px;font-weight:700;letter-spacing:0.24em;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
      ${safeCode}
    </div>
    <p style="margin:20px 0 6px;font-size:12px;color:#64748b;">Valid for ${mins} minutes. Never share this code with anyone.</p>
    <p style="margin:0;font-size:12px;color:#64748b;">有效期 ${mins} 分钟。如非本人操作，请忽略此邮件。</p>
  </div>
</body>
</html>`;

  return {
    to: input.to,
    subject,
    text,
    html,
  };
}

export class MailService {
  private readonly customTransport?: MailTransport;
  private readonly resendApiKey: string;
  private readonly smtpHost: string;
  private readonly smtpPort: number;
  private readonly smtpSecure: boolean;
  private readonly smtpUser: string;
  private readonly smtpPass: string;
  private readonly mailFrom: string;
  private readonly devOtpLog: boolean;
  private readonly nodeEnv: string;
  private readonly fetcher: typeof fetch;
  private smtpTransporter: nodemailer.Transporter | null = null;

  constructor(config: MailServiceConfig = {}) {
    const env = process.env;
    this.customTransport = config.transport;
    this.resendApiKey = (config.resendApiKey ?? env.RESEND_API_KEY ?? '').trim();
    this.smtpHost = (config.smtpHost ?? env.SMTP_HOST ?? '').trim();
    this.smtpPort = Number(config.smtpPort ?? env.SMTP_PORT ?? 465);
    this.smtpSecure =
      config.smtpSecure ??
      (env.SMTP_SECURE !== undefined ? env.SMTP_SECURE === '1' || env.SMTP_SECURE === 'true' : this.smtpPort === 465);
    this.smtpUser = (config.smtpUser ?? env.SMTP_USER ?? '').trim();
    this.smtpPass = (config.smtpPass ?? env.SMTP_PASS ?? '').trim();
    this.mailFrom = (config.mailFrom ?? env.MAIL_FROM ?? '').trim();
    this.devOtpLog = config.devOtpLog ?? env.DEV_OTP_LOG === '1';
    this.nodeEnv = (config.nodeEnv ?? env.NODE_ENV ?? 'development').trim();
    this.fetcher = config.fetcher ?? fetch;
  }

  get provider(): 'custom' | 'resend' | 'smtp' | 'dev_log' | 'unconfigured' {
    if (this.customTransport) return 'custom';
    if (this.resendApiKey && this.mailFrom) return 'resend';
    if (this.smtpHost && this.smtpUser && this.smtpPass && this.mailFrom) return 'smtp';
    if (this.nodeEnv !== 'production' && this.devOtpLog) return 'dev_log';
    return 'unconfigured';
  }

  get isConfigured(): boolean {
    return this.provider !== 'unconfigured';
  }

  private getSmtpTransporter(): nodemailer.Transporter {
    if (!this.smtpTransporter) {
      this.smtpTransporter = nodemailer.createTransport({
        host: this.smtpHost,
        port: this.smtpPort,
        secure: this.smtpSecure,
        auth: {
          user: this.smtpUser,
          pass: this.smtpPass,
        },
      });
    }
    return this.smtpTransporter;
  }

  async sendMail(message: MailMessage): Promise<void> {
    if (this.customTransport) {
      await this.customTransport.send(message);
      return;
    }

    if (this.resendApiKey && this.mailFrom) {
      const resp = await this.fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.mailFrom,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          html: message.html,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!resp.ok) {
        const bodyText = await resp.text().catch(() => '');
        throw new MailDeliveryError(`Resend API error (${resp.status}): ${bodyText.slice(0, 200)}`);
      }
      return;
    }

    if (this.smtpHost && this.smtpUser && this.smtpPass && this.mailFrom) {
      try {
        await this.getSmtpTransporter().sendMail({
          from: this.mailFrom,
          to: message.to,
          subject: message.subject,
          text: message.text,
          html: message.html,
        });
        return;
      } catch (err) {
        throw new MailDeliveryError(
          err instanceof Error ? `SMTP delivery failed: ${err.message}` : 'SMTP delivery failed'
        );
      }
    }

    if (this.nodeEnv !== 'production' && this.devOtpLog) {
      console.log(`[DEV_OTP_LOG] To: ${message.to} | ${message.subject}\n${message.text}`);
      return;
    }

    throw new MailNotConfiguredError('Mail delivery not configured');
  }

  async sendOtpEmail(input: {
    to: string;
    code: string;
    expiresMinutes?: number;
  }): Promise<void> {
    const message = buildOtpEmailMessage({
      to: input.to,
      code: input.code,
      expiresMinutes: input.expiresMinutes ?? 10,
    });
    if (this.nodeEnv !== 'production' && this.devOtpLog && this.provider === 'dev_log') {
      console.log(`[DEV_OTP_LOG] Email OTP for ${input.to}: ${input.code}`);
      return;
    }
    await this.sendMail(message);
  }
}

export function createMailService(config: MailServiceConfig = {}): MailService {
  return new MailService(config);
}
