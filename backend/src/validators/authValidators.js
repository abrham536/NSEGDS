const { z } = require('zod');

const loginSchema = {
  body: z.object({
    username: z
      .string({ required_error: 'Username is required' })
      .trim()
      .min(1, 'Username and password are required')
      .max(64, 'Username is too long'),
    password: z
      .string({ required_error: 'Password is required' })
      .min(1, 'Username and password are required')
      .max(128, 'Password is too long')
  })
};

const changePasswordSchema = {
  body: z.object({
    currentPassword: z
      .string({ required_error: 'Current password is required' })
      .min(1, 'Current password and new password are required'),
    newPassword: z
      .string({ required_error: 'New password is required' })
      .min(1, 'Current password and new password are required')
  })
};

const forgotPasswordSchema = {
  body: z.object({
    identifier: z
      .string({ required_error: 'Username or email is required' })
      .trim()
      .min(2, 'Please enter your username or email')
      .max(120, 'Input is too long'),
    note: z.string().trim().max(250).optional().default('')
  })
};

module.exports = {
  loginSchema,
  changePasswordSchema,
  forgotPasswordSchema
};
