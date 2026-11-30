import Joi from "joi";
import { emailSchema } from "./sharedSchemas";

export const registerSchema = Joi.object({
  email: emailSchema.required(),
  password: Joi.string().min(6).max(50).required().messages({
    "string.min": "Password must be at least 6 characters long",
    "string.max": "Password must not exceed 50 characters",
  }),
  name: Joi.string().max(100).optional(),
  surname: Joi.string().max(100).optional(),
  city: Joi.string().max(100).optional(),
  country: Joi.string().max(100).optional(),
  captchaToken: Joi.string().max(2048).required().messages({
    "any.required": "Captcha verification is required",
    "string.empty": "Captcha verification is required",
  }),
});

export const loginSchema = Joi.object({
  email: emailSchema.required(),
  password: Joi.string().required(),
});

export const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required(),
  newPassword: Joi.string().min(6).max(50).required().messages({
    "string.min": "New password must be at least 6 characters long",
    "string.max": "New password must not exceed 50 characters",
  }),
});

export const resetPasswordSchema = Joi.object({
  token: Joi.string().hex().length(64).required().messages({
    "string.hex": "Reset token is invalid",
    "string.length": "Reset token is invalid",
  }),
  newPassword: Joi.string().min(6).max(50).required().messages({
    "string.min": "New password must be at least 6 characters long",
    "string.max": "New password must not exceed 50 characters",
  }),
});

export const forgotPasswordSchema = Joi.object({
  email: emailSchema.required(),
});

export const verifyEmailSchema = Joi.object({
  email: emailSchema.required(),
  code: Joi.string()
    .pattern(/^\d{6}$/)
    .required()
    .messages({
      "string.pattern.base": "Verification code must be 6 digits",
      "string.empty": "Verification code is required",
      "any.required": "Verification code is required",
    }),
});

export const resendVerificationSchema = Joi.object({
  email: emailSchema.required(),
});
