// backend/validators/authValidators.js
const { z } = require('zod');

// bcrypt only uses the first 72 bytes of a password, so longer ones would be silently truncated.
const PASSWORD_MAX_BYTES = 72;

// Emails are compared case-insensitively: "Test@x.com" and "test@x.com" are the same account.
const email = z
  .string()
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address.');

const registerSchema = z.object({
  // The form sends "" when the optional name is left blank; treat that as no name.
  name: z
    .string()
    .trim()
    .max(255, 'Name must be at most 255 characters.')
    .optional()
    .transform((value) => value || undefined),
  email,
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long.')
    .refine((value) => Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_BYTES, {
      message: `Password must be at most ${PASSWORD_MAX_BYTES} characters long.`,
    }),
});

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required.'),
});

const code = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code from the email.');

const verifyCodeSchema = z.object({ email, code });

const requestCodeSchema = z.object({ email });

const googleSchema = z.object({
  credential: z.string().min(1, 'Google credential is required.').max(4096),
});

module.exports = {
  registerSchema,
  loginSchema,
  verifyCodeSchema,
  requestCodeSchema,
  googleSchema,
  PASSWORD_MAX_BYTES,
};
