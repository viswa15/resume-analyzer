// backend/services/emailService.js
// Sends email through Resend's REST API (https://resend.com/docs/api-reference/emails/send-email).
// Email is optional: without RESEND_API_KEY, isEmailConfigured() is false and job alerts only
// show up inside the app.

const logger = require('../utils/logger');

const RESEND_URL = 'https://api.resend.com/emails';
// Resend's shared test sender works without a verified domain, but then Resend only delivers to
// the email address that owns the Resend account. Verify a domain to email every user.
const DEFAULT_FROM = 'Shortlist Job Alerts <onboarding@resend.dev>';

const isEmailConfigured = () => Boolean(process.env.RESEND_API_KEY);

/**
 * @param {{ to: string, subject: string, html: string, text: string, unsubscribeUrl?: string, from?: string }} message
 * @returns {Promise<boolean>} true if Resend accepted the email.
 */
const sendEmail = async ({ to, subject, html, text, unsubscribeUrl, from }) => {
  if (!isEmailConfigured()) return false;
  try {
    const response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.RESEND_API_KEY}` },
      body: JSON.stringify({
        from: from || process.env.ALERTS_FROM_EMAIL || DEFAULT_FROM,
        to: [to],
        subject,
        html,
        text,
        // Lets mail apps show their own one-click "Unsubscribe" button.
        ...(unsubscribeUrl ? {
          headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      logger.error(`Resend rejected an email (${response.status}): ${body.slice(0, 300)}`);
      return false;
    }
    return true;
  } catch (err) {
    logger.error(`Email send failed: ${err.message}`);
    return false;
  }
};

module.exports = { sendEmail, isEmailConfigured };
