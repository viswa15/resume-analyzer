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

// The rule for any password a user chooses: at sign-up, reset or change.
const newPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_BYTES, {
    message: `Password must be at most ${PASSWORD_MAX_BYTES} characters long.`,
  });

const registerSchema = z.object({
  // The form sends "" when the optional name is left blank; treat that as no name.
  name: z
    .string()
    .trim()
    .max(255, 'Name must be at most 255 characters.')
    .optional()
    .transform((value) => value || undefined),
  email,
  password: newPassword,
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

// Forgot password, step 2: the emailed code plus the new password.
const resetPasswordSchema = z.object({ email, code, password: newPassword });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword,
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, 'Name cannot be empty.').max(255, 'Name must be at most 255 characters.'),
});

// Deleting an account is confirmed by typing the account's email address.
const deleteAccountSchema = z.object({ confirmEmail: email });

module.exports = {
  registerSchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateProfileSchema,
  deleteAccountSchema,
  loginSchema,
  verifyCodeSchema,
  requestCodeSchema,
  googleSchema,
  PASSWORD_MAX_BYTES,
};
