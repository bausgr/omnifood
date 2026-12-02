// POST /api/signup and POST /api/confirm.
// Sign-ups go to Brevo (contacts + mail) and to our own users table; the confirmation link carries a signed token.
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { BrevoError } from '../lib/brevo.js';
import { sameOrigin } from '../lib/same-origin.js';
import { createDailyCap, createEmailThrottle, inboxKey } from '../lib/throttle.js';
import { signToken, verifyToken } from '../lib/token.js';
import { validateSignup } from '../lib/validate-signup.js';
import { renderWelcomeEmail } from '../emails/welcome.js';

const SIGNUP_FAILED = 'We could not sign you up right now. Please try again later.';
const CONFIRM_FAILED = 'We could not confirm your registration right now. Please try again later.';

// A database problem must never break sign-up (Brevo is what sends the mail).
// Log only the error type: messages can contain the email address.
async function bestEffort(task) {
  try {
    await task();
  } catch (error) {
    console.error('User store failed:', error?.name ?? 'Error');
  }
}

function isoDate(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function splitName(fullName) {
  const [first, ...rest] = fullName.split(' ');
  return { firstName: first, lastName: rest.join(' ') };
}

function createIpLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({ error: 'Too many requests. Please try again later.' });
    },
  });
}

export function createSignupRouter({ config, brevo, users, now = Date.now, ipLimit = 5 }) {
  const router = express.Router();

  // Per-IP limits, one bucket per route (form mistakes must not block the confirm click).
  // They run before the Origin check and body parsing, so forged and malformed requests count too.
  const signupLimiter = createIpLimiter(ipLimit);
  const confirmLimiter = createIpLimiter(ipLimit);
  const checkOrigin = sameOrigin(config.baseUrl);
  const parseJson = express.json({ limit: '10kb' });
  // Per inbox: 1 email per 10 minutes, 3 per 48 hours. Across all visitors: 200 per day.
  const emailThrottle = createEmailThrottle({ windowMs: 10 * 60_000, maxSends: 3, periodMs: 48 * 3600_000 });
  const dailyCap = createDailyCap({ limit: 200 });

  async function sendWelcome(email, fullName) {
    const key = inboxKey(email);
    if (!emailThrottle.allow(key, now())) return;
    if (!dailyCap.allow(now())) {
      emailThrottle.release(key);
      console.warn('Daily welcome-email cap reached; not sending.');
      return;
    }
    const { firstName } = splitName(fullName);
    const token = signToken(email, config.tokenSecret, { now: now() });
    const confirmUrl = `${config.baseUrl}/?confirm=${encodeURIComponent(token)}`;
    const { subject, html } = renderWelcomeEmail({ firstName, confirmUrl });
    try {
      await brevo.sendEmail({
        sender: { email: config.brevo.senderEmail, name: config.brevo.senderName },
        to: [{ email, name: fullName }],
        subject,
        htmlContent: html,
      });
    } catch (error) {
      emailThrottle.release(key);
      dailyCap.release();
      throw error;
    }
  }

  router.post('/signup', signupLimiter, checkOrigin, parseJson, async (req, res, next) => {
    const result = validateSignup(req.body);
    if (!result.ok) {
      res.status(400).json({ error: 'Please check the form.', fields: result.fields });
      return;
    }
    const { fullName, email, heardFrom, honeypot } = result.data;

    // Honeypot: real visitors never see this field. Pretend success, do nothing.
    if (honeypot) {
      res.json({ ok: true });
      return;
    }

    await bestEffort(() => users.recordSignup({ name: fullName, email, heardFrom }));

    try {
      const existing = await brevo.getContact(email);
      if (!existing) {
        const { firstName, lastName } = splitName(fullName);
        await brevo.createContact({
          email,
          listIds: [config.brevo.listId],
          attributes: {
            FIRSTNAME: firstName,
            LASTNAME: lastName,
            HEARD_FROM: heardFrom,
            CONFIRMED: false,
            SIGNUP_DATE: isoDate(now()),
          },
        });
        await sendWelcome(email, fullName);
      } else if (existing.attributes?.CONFIRMED !== true) {
        // Existing details are never overwritten from the form; only the email is resent.
        await sendWelcome(email, fullName);
      }
      // Same answer for new, unconfirmed and confirmed addresses.
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof BrevoError) {
        // Brevo's message can contain the email address: log the status only.
        console.error(`Sign-up failed: Brevo status ${error.status}`);
        res.status(502).json({ error: SIGNUP_FAILED });
        return;
      }
      next(error);
    }
  });

  router.post('/confirm', confirmLimiter, checkOrigin, parseJson, async (req, res, next) => {
    const result = verifyToken(req.body?.token, config.tokenSecret, { now: now() });
    if (!result.ok) {
      res.status(result.reason === 'expired' ? 410 : 400).json({ error: result.reason });
      return;
    }

    try {
      await brevo.updateContact(result.email, { CONFIRMED: true, CONFIRMED_AT: isoDate(now()) });
      await bestEffort(() => users.markConfirmed(result.email, new Date(now())));
      res.json({ ok: true });
    } catch (error) {
      if (error instanceof BrevoError && error.status === 404) {
        res.status(400).json({ error: 'invalid' });
        return;
      }
      if (error instanceof BrevoError) {
        console.error(`Confirmation failed: Brevo status ${error.status}`);
        res.status(502).json({ error: CONFIRM_FAILED });
        return;
      }
      next(error);
    }
  });

  return router;
}
