import { Request, Response, NextFunction } from "express";
import {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  resetPasswordSchema,
  forgotPasswordSchema,
  verifyEmailSchema,
  resendVerificationSchema,
} from "./schemas/authSchemas";
import { InvalidRequestException } from "@utility/exceptions";

export const validateRegisterInput = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { error } = registerSchema.validate(req.body);

  if (error) {
    throw new InvalidRequestException(error.details[0].message);
  }

  next();
};

export const validateLoginInput = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { error } = loginSchema.validate(req.body);

  if (error) {
    throw new InvalidRequestException(error.details[0].message);
  }

  next();
};

export const validateChangePasswordInput = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { error } = changePasswordSchema.validate(req.body);

  if (error) {
    throw new InvalidRequestException(error.details[0].message);
  }

  next();
};

export const validateResetPasswordInput = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { error } = resetPasswordSchema.validate(req.body);

  if (error) {
    throw new InvalidRequestException(error.details[0].message);
  }

  next();
};

export const validateForgotPasswordInput = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { error } = forgotPasswordSchema.validate(req.body);

  if (error) {
    throw new InvalidRequestException(error.details[0].message);
  }

  next();
};

export const validateVerifyEmailInput = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { error } = verifyEmailSchema.validate(req.body);

  if (error) {
    throw new InvalidRequestException(error.details[0].message);
  }

  next();
};

export const validateResendVerificationInput = (
  req: Request,
  _res: Response,
  next: NextFunction
) => {
  const { error } = resendVerificationSchema.validate(req.body);

  if (error) {
    throw new InvalidRequestException(error.details[0].message);
  }

  next();
};
