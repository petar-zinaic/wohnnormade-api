import {
  EmailVerificationCode,
  PasswordResetToken,
  Prisma,
  User,
} from "@prisma/client";
import BaseRepository from "./BaseRepository";
import { CreateUserInput, UpdateUserInput } from "@requestType/AuthTypes";

export type UserWithTenants = Prisma.UserGetPayload<{
  include: { tenants: true };
}>;

// Every field except the password hash
const publicUserSelect = Prisma.validator<Prisma.UserSelect>()({
  id: true,
  email: true,
  name: true,
  surname: true,
  city: true,
  country: true,
  createdAt: true,
  updatedAt: true,
  tenants: true,
});

export type PublicUserWithTenants = Prisma.UserGetPayload<{
  select: typeof publicUserSelect;
}>;

export default class UserRepository extends BaseRepository {
  constructor() {
    super();
  }

  async findUserByEmail(email: string): Promise<UserWithTenants | null> {
    return await this.prismaClient.user.findUnique({
      where: { email },
      include: {
        tenants: true,
      },
    });
  }

  async findUserById(id: number): Promise<UserWithTenants | null> {
    return await this.prismaClient.user.findUnique({
      where: { id },
      include: {
        tenants: true,
      },
    });
  }

  async createUserWithDetails(
    userData: CreateUserInput & { password: string }
  ): Promise<User> {
    return await this.prismaClient.user.create({
      data: {
        email: userData.email,
        password: userData.password,
        name: userData.name,
        surname: userData.surname,
        city: userData.city,
        country: userData.country,
      },
    });
  }

  async updateUser(
    userId: number,
    userData: UpdateUserInput
  ): Promise<UserWithTenants> {
    // Copy only editable profile fields so password or id can never be set here
    const { email, name, surname, city, country } = userData;

    return await this.prismaClient.user.update({
      where: { id: userId },
      data: { email, name, surname, city, country },
      include: {
        tenants: true,
      },
    });
  }

  async deleteUser(userId: number): Promise<User> {
    return await this.prismaClient.user.delete({
      where: { id: userId },
    });
  }

  async getAllUsers(): Promise<PublicUserWithTenants[]> {
    return await this.prismaClient.user.findMany({
      select: publicUserSelect,
    });
  }

  async updateUserPassword(
    userId: number,
    hashedPassword: string
  ): Promise<User> {
    return await this.prismaClient.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });
  }

  async createResetToken(
    userId: number,
    tokenHash: string,
    expiresAt: Date
  ): Promise<PasswordResetToken> {
    return await this.prismaClient.passwordResetToken.create({
      data: { userId, tokenHash, expiresAt },
    });
  }

  async findResetTokenByHash(
    tokenHash: string
  ): Promise<PasswordResetToken | null> {
    return await this.prismaClient.passwordResetToken.findUnique({
      where: { tokenHash },
    });
  }

  async deleteUnusedResetTokensForUser(userId: number): Promise<void> {
    await this.prismaClient.passwordResetToken.deleteMany({
      where: { userId, usedAt: null },
    });
  }

  async resetPasswordWithToken(
    tokenId: number,
    userId: number,
    hashedPassword: string
  ): Promise<void> {
    await this.prismaClient.$transaction([
      this.prismaClient.user.update({
        where: { id: userId },
        data: { password: hashedPassword },
      }),
      this.prismaClient.user.updateMany({
        where: { id: userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date() },
      }),
      this.prismaClient.emailVerificationCode.deleteMany({
        where: { userId },
      }),
      this.prismaClient.passwordResetToken.update({
        where: { id: tokenId },
        data: { usedAt: new Date() },
      }),
    ]);
  }

  async updateUnverifiedUser(
    userId: number,
    userData: CreateUserInput & { password: string }
  ): Promise<User> {
    const { password, name, surname, city, country } = userData;

    return await this.prismaClient.user.update({
      where: { id: userId },
      data: { password, name, surname, city, country },
    });
  }

  async findVerificationCode(
    userId: number
  ): Promise<EmailVerificationCode | null> {
    return await this.prismaClient.emailVerificationCode.findUnique({
      where: { userId },
    });
  }

  async upsertVerificationCode(
    userId: number,
    data: {
      codeHash: string;
      expiresAt: Date;
      sentCount: number;
      windowStartedAt: Date;
    }
  ): Promise<EmailVerificationCode> {
    const values = { ...data, attempts: 0, createdAt: new Date() };

    return await this.prismaClient.emailVerificationCode.upsert({
      where: { userId },
      create: { userId, ...values },
      update: values,
    });
  }

  async consumeVerificationAttempt(
    codeId: number,
    maxAttempts: number
  ): Promise<boolean> {
    const { count } = await this.prismaClient.emailVerificationCode.updateMany({
      where: { id: codeId, attempts: { lt: maxAttempts } },
      data: { attempts: { increment: 1 } },
    });

    return count === 1;
  }

  async markEmailVerified(userId: number): Promise<User> {
    const [user] = await this.prismaClient.$transaction([
      this.prismaClient.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: new Date() },
      }),
      this.prismaClient.emailVerificationCode.deleteMany({
        where: { userId },
      }),
    ]);

    return user;
  }
}
