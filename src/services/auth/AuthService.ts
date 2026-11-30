import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import BaseService from "../BaseService";
import EmailService from "@services/EmailService";
import UserRepository from "@repository/database/UserRepository";
import {
  RegisterInput,
  LoginInput,
  ChangePasswordInput,
  ResetPasswordInput,
  ForgotPasswordInput,
  VerifyEmailInput,
  ResendVerificationInput,
} from "@requestType/AuthTypes";
import {
  RegisterResponse,
  LoginResponse,
  ChangePasswordResponse,
  ResetPasswordResponse,
  ForgotPasswordResponse,
  AuthResponse,
  VerifyEmailResponse,
  ResendVerificationResponse,
} from "@responseType/AuthTypes";
import { User } from "@prisma/client";
import {
  EmailAlreadyExistsException,
  EmailNotVerifiedException,
  InvalidCaptchaException,
  InvalidCredentialsException,
  InvalidResetTokenException,
  InvalidVerificationCodeException,
  NotFoundException,
} from "@exceptions";
import envConfig from "@config/environment";
import { verifyTurnstileToken } from "@utility/helpers/captchaHelper";
import { Language } from "@enums/language";

const SALT_ROUNDS = 10;
const RESET_TOKEN_TTL_MINUTES = 60;
const FORGOT_PASSWORD_MESSAGE =
  "If an account with this email exists, a password reset link has been sent";

const VERIFICATION_CODE_TTL_MINUTES = 15;
const VERIFICATION_MAX_ATTEMPTS = 5;
const VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000;
const VERIFICATION_MAX_SENDS_PER_WINDOW = 5;
const VERIFICATION_SEND_WINDOW_MS = 24 * 60 * 60 * 1000;
const REGISTER_MESSAGE =
  "We sent a verification code to your email. Enter it to finish registration.";
const RESEND_VERIFICATION_MESSAGE =
  "If this email belongs to an unconfirmed account, a new verification code has been sent";

export default class AuthService extends BaseService<UserRepository> {
  private emailService: EmailService;

  constructor() {
    super(new UserRepository());
    this.emailService = new EmailService();
  }

  async register(
    data: RegisterInput,
    language: Language
  ): Promise<RegisterResponse> {
    // Reject bots before touching the database
    const isHuman = await verifyTurnstileToken(data.captchaToken);
    if (!isHuman) {
      throw new InvalidCaptchaException();
    }

    const existingUser = await this._repository.findUserByEmail(data.email);
    if (existingUser?.emailVerifiedAt) {
      throw new EmailAlreadyExistsException();
    }

    const hashedPassword = await bcrypt.hash(data.password, SALT_ROUNDS);
    const userData = {
      email: data.email,
      password: hashedPassword,
      name: data.name,
      surname: data.surname,
      city: data.city,
      country: data.country,
    };

    const user = existingUser
      ? await this._repository.updateUnverifiedUser(existingUser.id, userData)
      : await this._repository.createUserWithDetails(userData);

    await this.sendVerificationCode(user, language);

    return {
      email: user.email,
      verificationRequired: true,
      message: REGISTER_MESSAGE,
    };
  }

  async login(data: LoginInput, language: Language): Promise<LoginResponse> {
    // Find user by email
    const user = await this._repository.findUserByEmail(data.email);
    if (!user) {
      throw new InvalidCredentialsException();
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(data.password, user.password);
    if (!isPasswordValid) {
      throw new InvalidCredentialsException();
    }

    if (!user.emailVerifiedAt) {
      await this.sendVerificationCode(user, language);
      throw new EmailNotVerifiedException();
    }

    return this.buildAuthResponse(user);
  }

  async verifyEmail(data: VerifyEmailInput): Promise<VerifyEmailResponse> {
    const user = await this._repository.findUserByEmail(data.email);
    if (!user || user.emailVerifiedAt) {
      throw new InvalidVerificationCodeException();
    }

    const verification = await this._repository.findVerificationCode(user.id);
    if (!verification || verification.expiresAt.getTime() < Date.now()) {
      throw new InvalidVerificationCodeException();
    }

    const hasAttemptLeft = await this._repository.consumeVerificationAttempt(
      verification.id,
      VERIFICATION_MAX_ATTEMPTS
    );
    if (
      !hasAttemptLeft ||
      !this.safeEqual(this.hashVerificationCode(data.code), verification.codeHash)
    ) {
      throw new InvalidVerificationCodeException();
    }

    const verifiedUser = await this._repository.markEmailVerified(user.id);
    return this.buildAuthResponse(verifiedUser);
  }

  async resendVerification(
    data: ResendVerificationInput,
    language: Language
  ): Promise<ResendVerificationResponse> {
    const user = await this._repository.findUserByEmail(data.email);
    if (user && !user.emailVerifiedAt) {
      await this.sendVerificationCode(user, language);
    }

    return { message: RESEND_VERIFICATION_MESSAGE };
  }

  async changePassword(
    userId: number,
    data: ChangePasswordInput
  ): Promise<ChangePasswordResponse> {
    // Find user
    const user = await this._repository.findUserById(userId);
    if (!user) {
      throw new NotFoundException("User");
    }

    // Verify current password
    const isCurrentPasswordValid = await bcrypt.compare(
      data.currentPassword,
      user.password
    );
    if (!isCurrentPasswordValid) {
      throw new InvalidCredentialsException("Current password is incorrect.");
    }

    // Hash new password
    const hashedNewPassword = await bcrypt.hash(data.newPassword, SALT_ROUNDS);

    // Update password
    await this._repository.updateUserPassword(userId, hashedNewPassword);

    return {
      message: "Password changed successfully",
    };
  }

  async forgotPassword(
    data: ForgotPasswordInput,
    language: Language
  ): Promise<ForgotPasswordResponse> {
    // Same response whether or not the email exists, so accounts can't be discovered
    const user = await this._repository.findUserByEmail(data.email);
    if (!user) {
      return { message: FORGOT_PASSWORD_MESSAGE };
    }

    // Only one active reset link per user
    await this._repository.deleteUnusedResetTokensForUser(user.id);

    // Store only the hash; the raw token exists only in the email link
    const resetToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000);
    await this._repository.createResetToken(
      user.id,
      this.hashResetToken(resetToken),
      expiresAt
    );

    try {
      await this.emailService.sendPasswordReset({
        recipient: { name: user.name || undefined, email: user.email },
        resetToken,
        expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
        language,
      });
    } catch (emailError) {
      console.error("Failed to send password reset email:", emailError);
    }

    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  async resetPassword(
    data: ResetPasswordInput
  ): Promise<ResetPasswordResponse> {
    const resetToken = await this._repository.findResetTokenByHash(
      this.hashResetToken(data.token)
    );

    if (
      !resetToken ||
      resetToken.usedAt ||
      resetToken.expiresAt.getTime() < Date.now()
    ) {
      throw new InvalidResetTokenException();
    }

    // Hash new password
    const hashedNewPassword = await bcrypt.hash(data.newPassword, SALT_ROUNDS);

    // Update password and mark the token used in one transaction
    await this._repository.resetPasswordWithToken(
      resetToken.id,
      resetToken.userId,
      hashedNewPassword
    );

    return {
      message: "Password reset successfully",
    };
  }

  private hashResetToken(token: string): string {
    return crypto.createHash("sha256").update(token).digest("hex");
  }

  private async sendVerificationCode(
    user: User,
    language: Language
  ): Promise<void> {
    const now = Date.now();
    const existing = await this._repository.findVerificationCode(user.id);

    let sentCount = 1;
    let windowStartedAt = new Date(now);

    if (existing) {
      if (now - existing.createdAt.getTime() < VERIFICATION_RESEND_COOLDOWN_MS) {
        return;
      }

      const windowActive =
        now - existing.windowStartedAt.getTime() < VERIFICATION_SEND_WINDOW_MS;
      if (windowActive) {
        if (existing.sentCount >= VERIFICATION_MAX_SENDS_PER_WINDOW) {
          console.warn(
            `Verification code limit reached for user ${user.id}; no email sent`
          );
          return;
        }
        sentCount = existing.sentCount + 1;
        windowStartedAt = existing.windowStartedAt;
      }
    }

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
    await this._repository.upsertVerificationCode(user.id, {
      codeHash: this.hashVerificationCode(code),
      expiresAt: new Date(now + VERIFICATION_CODE_TTL_MINUTES * 60 * 1000),
      sentCount,
      windowStartedAt,
    });

    try {
      await this.emailService.sendVerificationCode({
        recipient: { name: user.name || undefined, email: user.email },
        code,
        expiresInMinutes: VERIFICATION_CODE_TTL_MINUTES,
        language,
      });
    } catch (emailError) {
      console.error("Failed to send verification email:", emailError);
    }
  }

  private hashVerificationCode(code: string): string {
    return crypto
      .createHmac("sha256", envConfig.auth.jwtSecret)
      .update(code)
      .digest("hex");
  }

  private safeEqual(a: string, b: string): boolean {
    const bufferA = Buffer.from(a);
    const bufferB = Buffer.from(b);
    return (
      bufferA.length === bufferB.length &&
      crypto.timingSafeEqual(bufferA, bufferB)
    );
  }

  private buildAuthResponse(user: User): AuthResponse {
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        surname: user.surname,
        city: user.city,
        country: user.country,
        createdAt: user.createdAt,
      },
      token: this.generateToken(user.id),
    };
  }

  private generateToken(userId: number): string {
    return jwt.sign({ userId }, envConfig.auth.jwtSecret, { expiresIn: "24h" });
  }

  verifyToken(token: string): { userId: number } {
    return jwt.verify(token, envConfig.auth.jwtSecret) as { userId: number };
  }
}
