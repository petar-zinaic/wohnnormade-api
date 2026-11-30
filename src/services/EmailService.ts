import { Resend } from 'resend';
import envConfig from '@config/environment';
import { escapeHtml, escapeMultilineHtml } from '@utility/helpers/htmlHelper';
import { Language } from '@enums/language';

const BRAND = 'Wohnnomade';

const FOOTER_TEXT: Record<Language, string> = {
  [Language.EN]: `This message was sent through ${BRAND}. Please do not reply directly to this email.`,
  [Language.DE]: `Diese Nachricht wurde über ${BRAND} gesendet. Bitte antworten Sie nicht direkt auf diese E-Mail.`
};

const VERIFICATION_TEXT: Record<Language, {
  subject: (code: string) => string;
  heading: string;
  body: (minutes: number) => string;
  ignore: string;
}> = {
  [Language.EN]: {
    subject: (code) => `${code} is your ${BRAND} verification code`,
    heading: 'Confirm your email address',
    body: (minutes) => `Enter this code on ${BRAND} to finish setting up your account. It is valid for ${minutes} minutes.`,
    ignore: `If you did not create a ${BRAND} account, you can ignore this email.`
  },
  [Language.DE]: {
    subject: (code) => `${code} ist Ihr ${BRAND}-Bestätigungscode`,
    heading: 'Bestätigen Sie Ihre E-Mail-Adresse',
    body: (minutes) => `Geben Sie diesen Code auf ${BRAND} ein, um die Einrichtung Ihres Kontos abzuschließen. Er ist ${minutes} Minuten gültig.`,
    ignore: `Falls Sie kein ${BRAND}-Konto erstellt haben, können Sie diese E-Mail ignorieren.`
  }
};

const PASSWORD_RESET_TEXT: Record<Language, {
  subject: string;
  heading: string;
  body: (minutes: number) => string;
  button: string;
  ignore: string;
}> = {
  [Language.EN]: {
    subject: `Reset your ${BRAND} password`,
    heading: 'Password reset request',
    body: (minutes) => `We received a request to reset your password. The link below is valid for ${minutes} minutes and can be used once.`,
    button: 'Reset password',
    ignore: 'If you did not request a password reset, you can ignore this email. Your password will not change.'
  },
  [Language.DE]: {
    subject: `Setzen Sie Ihr ${BRAND}-Passwort zurück`,
    heading: 'Passwort zurücksetzen',
    body: (minutes) => `Wir haben eine Anfrage erhalten, Ihr Passwort zurückzusetzen. Der folgende Link ist ${minutes} Minuten gültig und kann einmal verwendet werden.`,
    button: 'Passwort zurücksetzen',
    ignore: 'Falls Sie kein neues Passwort angefordert haben, können Sie diese E-Mail ignorieren. Ihr Passwort bleibt unverändert.'
  }
};

export default class EmailService {
  private resend: Resend;

  constructor() {
    this.resend = new Resend(envConfig.email.resendApiKey);
  }

  async sendInitialContact({
    sender,
    recipient,
    tenant,
    message,
    threadId
  }: {
    sender: { name?: string; surname?: string; email: string };
    recipient: { name?: string; surname?: string; email: string };
    tenant: { name: string; surname: string };
    message: string;
    threadId: string;
  }) {
    const senderName = `${sender.name || ''} ${sender.surname || ''}`.trim() || 'Anonymous Landlord';
    const tenantName = `${tenant.name} ${tenant.surname}`;

    const emailContent = {
      from: envConfig.email.fromEmail,
      to: [recipient.email],
      subject: `Contact Request Regarding Tenant: ${tenantName}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #333; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
            A landlord wants to contact you
          </h2>

          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0 0 10px 0;"><strong>From:</strong> ${escapeHtml(senderName)}</p>
            <p style="margin: 0 0 10px 0;"><strong>Email:</strong> ${escapeHtml(sender.email)}</p>
            <p style="margin: 0 0 10px 0;"><strong>Regarding tenant:</strong> ${escapeHtml(tenantName)}</p>
          </div>

          <div style="background-color: #fff; border: 1px solid #e9ecef; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="color: #333; margin-top: 0;">Message:</h3>
            <p style="line-height: 1.6; color: #555;">${escapeMultilineHtml(message)}</p>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${this.threadUrl(threadId)}"
               style="background-color: #f97316; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
              Reply to this message
            </a>
          </div>

          <div style="border-top: 1px solid #e9ecef; padding-top: 20px; margin-top: 30px; color: #6c757d; font-size: 14px;">
            <p>This message was sent through Wohnnomade. Please do not reply directly to this email.</p>
            <p>If you have any issues, please contact our support team.</p>
          </div>
        </div>
      `
    };

    return this.send(emailContent);
  }

  async sendReply({
    sender,
    recipient,
    tenant,
    message,
    threadId,
    originalMessage
  }: {
    sender: { name?: string; surname?: string; email: string };
    recipient: { name?: string; surname?: string; email: string };
    tenant: { name: string; surname: string };
    message: string;
    threadId: string;
    originalMessage?: string;
  }) {
    const senderName = `${sender.name || ''} ${sender.surname || ''}`.trim() || 'Anonymous Landlord';
    const tenantName = `${tenant.name} ${tenant.surname}`;

    const emailContent = {
      from: envConfig.email.fromEmail,
      to: [recipient.email],
      subject: `Re: Contact Request Regarding Tenant: ${tenantName}`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #333; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
            Reply to your message
          </h2>

          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0 0 10px 0;"><strong>From:</strong> ${escapeHtml(senderName)}</p>
            <p style="margin: 0 0 10px 0;"><strong>Email:</strong> ${escapeHtml(sender.email)}</p>
            <p style="margin: 0 0 10px 0;"><strong>Regarding tenant:</strong> ${escapeHtml(tenantName)}</p>
          </div>

          <div style="background-color: #fff; border: 1px solid #e9ecef; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="color: #333; margin-top: 0;">Reply:</h3>
            <p style="line-height: 1.6; color: #555;">${escapeMultilineHtml(message)}</p>
          </div>

          ${originalMessage ? `
          <div style="background-color: #f8f9fa; border-left: 4px solid #f97316; padding: 15px; margin: 20px 0;">
            <h4 style="color: #333; margin-top: 0;">Previous message:</h4>
            <p style="line-height: 1.6; color: #555; margin: 0;">${escapeMultilineHtml(originalMessage)}</p>
          </div>
          ` : ''}

          <div style="text-align: center; margin: 30px 0;">
            <a href="${this.threadUrl(threadId)}"
               style="background-color: #f97316; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
              Continue conversation
            </a>
          </div>

          <div style="border-top: 1px solid #e9ecef; padding-top: 20px; margin-top: 30px; color: #6c757d; font-size: 14px;">
            <p>This message was sent through Wohnnomade. Please do not reply directly to this email.</p>
            <p>If you have any issues, please contact our support team.</p>
          </div>
        </div>
      `
    };

    return this.send(emailContent);
  }

  async sendPasswordReset({
    recipient,
    resetToken,
    expiresInMinutes,
    language
  }: {
    recipient: { name?: string; email: string };
    resetToken: string;
    expiresInMinutes: number;
    language: Language;
  }) {
    const text = PASSWORD_RESET_TEXT[language];
    const resetUrl = `${envConfig.email.clientUrl}/reset-password?token=${encodeURIComponent(resetToken)}`;

    const emailContent = {
      from: envConfig.email.fromEmail,
      to: [recipient.email],
      subject: text.subject,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #333; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
            ${text.heading}
          </h2>

          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0 0 10px 0;">${this.greeting(language, recipient.name)}</p>
            <p style="margin: 0 0 10px 0;">${text.body(expiresInMinutes)}</p>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetUrl}"
               style="background-color: #f97316; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: bold;">
              ${text.button}
            </a>
          </div>

          <div style="border-top: 1px solid #e9ecef; padding-top: 20px; margin-top: 30px; color: #6c757d; font-size: 14px;">
            <p>${text.ignore}</p>
            <p>${FOOTER_TEXT[language]}</p>
          </div>
        </div>
      `
    };

    return this.send(emailContent);
  }

  async sendVerificationCode({
    recipient,
    code,
    expiresInMinutes,
    language
  }: {
    recipient: { name?: string; email: string };
    code: string;
    expiresInMinutes: number;
    language: Language;
  }) {
    const text = VERIFICATION_TEXT[language];

    const emailContent = {
      from: envConfig.email.fromEmail,
      to: [recipient.email],
      subject: text.subject(code),
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <h2 style="color: #333; border-bottom: 2px solid #f97316; padding-bottom: 10px;">
            ${text.heading}
          </h2>

          <div style="background-color: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <p style="margin: 0 0 10px 0;">${this.greeting(language, recipient.name)}</p>
            <p style="margin: 0 0 10px 0;">${text.body(expiresInMinutes)}</p>
          </div>

          <div style="text-align: center; margin: 30px 0;">
            <span style="display: inline-block; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #333; background-color: #fff7ed; border: 2px solid #f97316; border-radius: 8px; padding: 12px 24px;">
              ${escapeHtml(code)}
            </span>
          </div>

          <div style="border-top: 1px solid #e9ecef; padding-top: 20px; margin-top: 30px; color: #6c757d; font-size: 14px;">
            <p>${text.ignore}</p>
            <p>${FOOTER_TEXT[language]}</p>
          </div>
        </div>
      `
    };

    return this.send(emailContent);
  }

  private greeting(language: Language, name?: string): string {
    const hello = language === Language.DE ? 'Hallo' : 'Hello';
    return name ? `${hello} ${escapeHtml(name)},` : `${hello},`;
  }

  private threadUrl(threadId: string): string {
    return `${envConfig.email.clientUrl}/communications/thread/${encodeURIComponent(threadId)}`;
  }

  private async send(emailContent: { from: string; to: string[]; subject: string; html: string }) {
    try {
      // Resend reports API failures in the result instead of throwing
      const result = await this.resend.emails.send(emailContent);
      if (result.error) {
        if (result.error.name === 'rate_limit_exceeded' || /quota/i.test(result.error.message)) {
          console.error('Resend sending limit reached (free plan: 100 emails/day, 3,000/month):', result.error.message);
        }
        throw result.error;
      }
      return result;
    } catch (error) {
      console.error('Failed to send email:', error);
      throw new Error('Failed to send email');
    }
  }
}
