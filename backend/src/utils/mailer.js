const nodemailer = require('nodemailer');

/**
 * Creates a reusable Nodemailer transporter from environment variables.
 * Supports either:
 *   1) Gmail shortcut: EMAIL_USER + EMAIL_APP_PASSWORD
 *   2) Generic SMTP:   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS
 */
const createTransporter = () => {
  const emailUser = process.env.EMAIL_USER || process.env.SMTP_USER;
  const emailPass = process.env.EMAIL_APP_PASSWORD || process.env.SMTP_PASS;
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = Number(process.env.SMTP_PORT || 587);

  if (!emailUser || !emailPass) {
    return null;
  }

  if (smtpHost) {
    return nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: emailUser, pass: emailPass }
    });
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user: emailUser, pass: emailPass }
  });
};

/**
 * Sends a password reset notification email to the user's registered email address.
 * Never throws; returns { sent: boolean, configured: boolean, reason?: string }.
 */
const sendPasswordResetEmail = async ({ to, fullName, username, newPassword, resetBy, mustChangePassword }) => {
  if (!to || !String(to).trim()) {
    return { sent: false, configured: true, reason: 'User has no registered email address' };
  }

  const transporter = createTransporter();
  if (!transporter) {
    return {
      sent: false,
      configured: false,
      reason: 'SMTP / Gmail credentials (EMAIL_USER & EMAIL_APP_PASSWORD) are not configured in backend/.env'
    };
  }

  const fromAddress = process.env.SMTP_FROM || process.env.EMAIL_USER || process.env.SMTP_USER;
  const appUrl = process.env.CORS_ORIGIN || 'http://localhost:5173';

  const subject = 'North Shewa Essential Goods System — Your Password Has Been Reset';
  const text = [
    `Hello ${fullName || username},`,
    '',
    `Your password for the North Shewa Zone Essential Goods Distribution System has been reset by ${resetBy || 'your supervising authority'}.`,
    '',
    `Username: ${username}`,
    `New Password: ${newPassword}`,
    mustChangePassword ? 'Note: You will be asked to change this password after logging in.' : '',
    '',
    `Sign in here: ${appUrl}/login`,
    '',
    'If you did not request this reset, please contact your supervising office immediately.'
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #1e3a8a; margin-bottom: 8px;">Password Reset Notification</h2>
      <p>Hello <strong>${fullName || username}</strong>,</p>
      <p>Your password for the <strong>North Shewa Zone Essential Goods Distribution System</strong> has been reset by <strong>${resetBy || 'your supervising authority'}</strong>.</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Username:</strong> <code>${username}</code></p>
        <p style="margin: 4px 0;"><strong>New Password:</strong> <code>${newPassword}</code></p>
        ${mustChangePassword ? '<p style="margin: 8px 0 0; color: #b45309; font-size: 13px;">You will be required to set a new personal password on your next login.</p>' : ''}
      </div>
      <p><a href="${appUrl}/login" style="display: inline-block; background: #1e3a8a; color: #fff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: bold;">Sign In Now</a></p>
      <p style="font-size: 12px; color: #64748b; margin-top: 20px;">If you did not request this reset, please contact your supervising office immediately.</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: fromAddress,
      to: String(to).trim(),
      subject,
      text,
      html
    });
    return { sent: true, configured: true };
  } catch (err) {
    console.error('[Mailer] Failed to send password reset email:', err.message);
    return { sent: false, configured: true, reason: err.message };
  }
};

/**
 * Sends welcome login credentials (username + password) when a user is registered with a real email.
 * Never throws; returns { sent: boolean, configured: boolean, reason?: string }.
 */
const sendWelcomeCredentialsEmail = async ({ to, fullName, username, password, role, officeName, createdBy }) => {
  if (!to || !String(to).trim()) {
    return { sent: false, configured: true, reason: 'User has no registered email address' };
  }

  const transporter = createTransporter();
  if (!transporter) {
    return {
      sent: false,
      configured: false,
      reason: 'SMTP / Gmail credentials (EMAIL_USER & EMAIL_APP_PASSWORD) are not configured in backend/.env'
    };
  }

  const fromAddress = process.env.SMTP_FROM || process.env.EMAIL_USER || process.env.SMTP_USER;
  const appUrl = process.env.CORS_ORIGIN || 'http://localhost:5173';

  const subject = 'North Shewa Essential Goods System — Your Account Credentials';
  const text = [
    `Hello ${fullName || username},`,
    '',
    `Your account has been created on the North Shewa Zone Essential Goods Distribution System by ${createdBy || 'your supervising authority'}.`,
    '',
    `Role: ${role}`,
    officeName ? `Office: ${officeName}` : '',
    `Username: ${username}`,
    `Password: ${password}`,
    '',
    `Sign in here: ${appUrl}/login`,
    '',
    'For security, please change your password after signing in.'
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #1e3a8a; margin-bottom: 8px;">Welcome to North Shewa Essential Goods System</h2>
      <p>Hello <strong>${fullName || username}</strong>,</p>
      <p>Your account has been registered by <strong>${createdBy || 'your supervising authority'}</strong>.</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; margin: 16px 0;">
        <p style="margin: 4px 0;"><strong>Role:</strong> ${role}</p>
        ${officeName ? `<p style="margin: 4px 0;"><strong>Office:</strong> ${officeName}</p>` : ''}
        <p style="margin: 4px 0;"><strong>Username:</strong> <code>${username}</code></p>
        <p style="margin: 4px 0;"><strong>Password:</strong> <code>${password}</code></p>
      </div>
      <p><a href="${appUrl}/login" style="display: inline-block; background: #1e3a8a; color: #fff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: bold;">Sign In Now</a></p>
      <p style="font-size: 12px; color: #64748b; margin-top: 20px;">For security, you can change your password anytime from the top-right key icon after signing in.</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: fromAddress,
      to: String(to).trim(),
      subject,
      text,
      html
    });
    return { sent: true, configured: true };
  } catch (err) {
    console.error('[Mailer] Failed to send welcome credentials email:', err.message);
    return { sent: false, configured: true, reason: err.message };
  }
};

module.exports = {
  sendPasswordResetEmail,
  sendWelcomeCredentialsEmail
};
