import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/create-app.js';
import { BrevoError } from '../src/lib/brevo.js';
import { signToken, verifyToken } from '../src/lib/token.js';
import { fakeUsers, testConfig } from './helpers.js';

const ORIGIN = 'http://localhost:3000';
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const config = testConfig();

function fakeBrevo(existing = null) {
  return {
    getContact: vi.fn(async () => existing),
    createContact: vi.fn(async () => {}),
    updateContact: vi.fn(async () => {}),
    sendEmail: vi.fn(async () => {}),
  };
}

function setup(brevo = fakeBrevo(), users = fakeUsers()) {
  const app = createApp({ config, brevo, users, now: () => NOW });
  return { app, brevo, users };
}

const valid = { fullName: 'Ana Lopez', email: 'ana@example.com', heardFrom: 'youtube' };

function signup(app, body = valid, origin = ORIGIN) {
  const req = request(app).post('/api/signup');
  if (origin) req.set('Origin', origin);
  return req.send(body);
}

function confirmLinkFrom(brevo) {
  const html = brevo.sendEmail.mock.calls[0][0].htmlContent;
  return html.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
}

describe('POST /api/signup', () => {
  it('creates a new contact and sends the welcome email', async () => {
    const { app, brevo } = setup();
    const res = await signup(app);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(brevo.createContact).toHaveBeenCalledWith({
      email: 'ana@example.com',
      listIds: [config.brevo.listId],
      attributes: {
        FIRSTNAME: 'Ana',
        LASTNAME: 'Lopez',
        HEARD_FROM: 'youtube',
        CONFIRMED: false,
        SIGNUP_DATE: '2026-12-02',
      },
    });
    expect(brevo.sendEmail).toHaveBeenCalledTimes(1);
    const email = brevo.sendEmail.mock.calls[0][0];
    expect(email.to).toEqual([{ email: 'ana@example.com', name: 'Ana Lopez' }]);
    expect(email.sender).toEqual({ email: config.brevo.senderEmail, name: config.brevo.senderName });
    expect(email.subject).toBe('Welcome to Omnifood - please confirm your registration');
    const link = new URL(confirmLinkFrom(brevo));
    expect(link.origin + link.pathname).toBe(`${config.baseUrl}/`);
    expect(verifyToken(link.searchParams.get('confirm'), config.tokenSecret, { now: NOW })).toEqual({
      ok: true,
      email: 'ana@example.com',
    });
  });

  it('trims and lowercases the email', async () => {
    const { app, brevo } = setup();
    await signup(app, { ...valid, email: '  Me+Test@Gmail.com ' });
    expect(brevo.getContact).toHaveBeenCalledWith('me+test@gmail.com');
    expect(brevo.createContact.mock.calls[0][0].email).toBe('me+test@gmail.com');
  });

  it.each([
    ['Cher', 'Cher', ''],
    ['  Ana   Maria  Lopez ', 'Ana', 'Maria Lopez'],
  ])('splits the name %j', async (fullName, first, last) => {
    const { app, brevo } = setup();
    await signup(app, { ...valid, fullName });
    const { attributes } = brevo.createContact.mock.calls[0][0];
    expect(attributes.FIRSTNAME).toBe(first);
    expect(attributes.LASTNAME).toBe(last);
  });

  it.each([["Zoë O'Brien-Smith"], ['José Álvarez'], ['Dr. Ana Lopez'], ['Νίκος Παπαδόπουλος']])('accepts the name %j', async (fullName) => {
    const { app, brevo } = setup();
    const res = await signup(app, { ...valid, fullName });
    expect(res.status).toBe(200);
    expect(brevo.createContact).toHaveBeenCalledTimes(1);
  });

  it('resends the email to an existing unconfirmed contact without changing it', async () => {
    const { app, brevo } = setup(fakeBrevo({ attributes: { CONFIRMED: false, FIRSTNAME: 'Ana' }, listIds: [7] }));
    const res = await signup(app, { ...valid, fullName: 'Someone Else' });
    expect(res.body).toEqual({ ok: true });
    expect(brevo.createContact).not.toHaveBeenCalled();
    expect(brevo.updateContact).not.toHaveBeenCalled();
    expect(brevo.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('does nothing for an already confirmed contact', async () => {
    const { app, brevo } = setup(fakeBrevo({ attributes: { CONFIRMED: true }, listIds: [7] }));
    const res = await signup(app);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(brevo.createContact).not.toHaveBeenCalled();
    expect(brevo.updateContact).not.toHaveBeenCalled();
    expect(brevo.sendEmail).not.toHaveBeenCalled();
  });

  it('sends at most one welcome email per address per 10 minutes', async () => {
    const { app, brevo } = setup(fakeBrevo({ attributes: { CONFIRMED: false }, listIds: [7] }));
    await signup(app);
    const res = await signup(app);
    expect(res.body).toEqual({ ok: true });
    expect(brevo.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('sends at most 3 welcome emails per address in 48 hours', async () => {
    let clock = NOW;
    const brevo = fakeBrevo({ attributes: { CONFIRMED: false }, listIds: [7] });
    const app = createApp({ config, brevo, users: fakeUsers(), now: () => clock });
    for (let i = 0; i < 4; i += 1) {
      const res = await signup(app);
      expect(res.body).toEqual({ ok: true });
      clock += 11 * 60_000;
    }
    expect(brevo.sendEmail).toHaveBeenCalledTimes(3);
  });

  it('treats Gmail aliases of one inbox as the same address for the email limit', async () => {
    const { app, brevo } = setup();
    await signup(app, { ...valid, email: 'victim@gmail.com' });
    await signup(app, { ...valid, email: 'vic.tim+1@gmail.com' });
    await signup(app, { ...valid, email: 'victim+2@googlemail.com' });
    expect(brevo.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('stops sending welcome emails after 200 in one day, still answering ok', async () => {
    const brevo = fakeBrevo();
    // ipLimit raised so one test client can stand in for many visitors
    const app = createApp({ config, brevo, users: fakeUsers(), now: () => NOW, ipLimit: 1000 });
    for (let i = 0; i < 201; i += 1) {
      const res = await signup(app, { ...valid, email: `user${i}@example.com` });
      expect(res.body).toEqual({ ok: true });
    }
    expect(brevo.sendEmail).toHaveBeenCalledTimes(200);
  });

  it('answers 502 when sending fails, and lets a retry send', async () => {
    const brevo = fakeBrevo({ attributes: { CONFIRMED: false }, listIds: [7] });
    brevo.sendEmail.mockRejectedValueOnce(new BrevoError(500, 'smtp down'));
    const { app } = setup(brevo);
    expect((await signup(app)).status).toBe(502);
    expect((await signup(app)).status).toBe(200);
    expect(brevo.sendEmail).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{ ...valid, fullName: undefined }, 'fullName'],
    [{ ...valid, fullName: 'A' }, 'fullName'],
    [{ ...valid, fullName: 'A'.repeat(81) }, 'fullName'],
    [{ ...valid, fullName: 123 }, 'fullName'],
    [{ ...valid, fullName: 'https://evil.example/refund Claim now' }, 'fullName'],
    [{ ...valid, fullName: 'Ana 2000' }, 'fullName'],
    [{ ...valid, fullName: 'ana@example.com' }, 'fullName'],
    [{ ...valid, email: 'not-an-email' }, 'email'],
    [{ ...valid, email: ['ana@example.com'] }, 'email'],
    [{ ...valid, email: `${'a'.repeat(250)}@x.co` }, 'email'],
    [{ ...valid, heardFrom: 'tv' }, 'heardFrom'],
    [{ ...valid, heardFrom: '' }, 'heardFrom'],
  ])('rejects invalid input %#', async (body, field) => {
    const { app, brevo } = setup();
    const res = await signup(app, body);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Please check the form.');
    expect(Object.keys(res.body.fields)).toContain(field);
    expect(typeof res.body.fields[field]).toBe('string');
    expect(brevo.getContact).not.toHaveBeenCalled();
  });

  it('rejects a non-object JSON body', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/api/signup')
      .set('Origin', ORIGIN)
      .set('content-type', 'application/json')
      .send('[1,2]');
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(['email', 'fullName', 'heardFrom']);
  });

  it('pretends success when the honeypot is filled', async () => {
    const { app, brevo } = setup();
    const res = await signup(app, { ...valid, hp_check: 'Bots Inc' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(brevo.getContact).not.toHaveBeenCalled();
    expect(brevo.sendEmail).not.toHaveBeenCalled();
  });

  it.each([[null], ['https://evil.example']])('rejects Origin %j with 403', async (origin) => {
    const { app, brevo } = setup();
    const res = await signup(app, valid, origin);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'Forbidden' });
    expect(brevo.getContact).not.toHaveBeenCalled();
  });

  it('answers 502 with a generic message when Brevo fails', async () => {
    const brevo = fakeBrevo();
    brevo.getContact.mockRejectedValue(new BrevoError(500, 'Brevo internal detail'));
    const { app } = setup(brevo);
    const res = await signup(app);
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: 'We could not sign you up right now. Please try again later.' });
  });

  it('rate-limits the 6th request from one IP within 15 minutes', async () => {
    const { app } = setup();
    for (let i = 0; i < 5; i += 1) {
      const res = await signup(app, { ...valid, email: `user${i}@example.com` });
      expect(res.status).toBe(200);
    }
    const res = await signup(app, { ...valid, email: 'user6@example.com' });
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: 'Too many requests. Please try again later.' });
  });

  it('rejects malformed JSON with 400', async () => {
    const { app } = setup();
    const res = await request(app)
      .post('/api/signup')
      .set('Origin', ORIGIN)
      .set('content-type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
  });
});

describe('POST /api/confirm', () => {
  function confirm(app, token, origin = ORIGIN) {
    const req = request(app).post('/api/confirm');
    if (origin) req.set('Origin', origin);
    return req.send({ token });
  }

  const tokenNow = () => signToken('ana@example.com', config.tokenSecret, { now: NOW });

  it('marks the contact as confirmed', async () => {
    const { app, brevo } = setup();
    const res = await confirm(app, tokenNow());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(brevo.updateContact).toHaveBeenCalledWith('ana@example.com', {
      CONFIRMED: true,
      CONFIRMED_AT: '2026-12-02',
    });
  });

  it('answers 410 for an expired token', async () => {
    const { app, brevo } = setup();
    const token = signToken('ana@example.com', config.tokenSecret, { now: NOW - 49 * 3600_000 });
    const res = await confirm(app, token);
    expect(res.status).toBe(410);
    expect(res.body).toEqual({ error: 'expired' });
    expect(brevo.updateContact).not.toHaveBeenCalled();
  });

  it.each([['garbage'], [undefined], [42]])('answers 400 for an invalid token %j', async (token) => {
    const { app, brevo } = setup();
    const res = await confirm(app, token);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid' });
    expect(brevo.updateContact).not.toHaveBeenCalled();
  });

  it('answers 400 when the contact no longer exists in Brevo', async () => {
    const brevo = fakeBrevo();
    brevo.updateContact.mockRejectedValue(new BrevoError(404, 'Contact does not exist'));
    const { app } = setup(brevo);
    const res = await confirm(app, tokenNow());
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'invalid' });
  });

  it('answers 502 when Brevo fails', async () => {
    const brevo = fakeBrevo();
    brevo.updateContact.mockRejectedValue(new BrevoError(500, 'boom'));
    const { app } = setup(brevo);
    const res = await confirm(app, tokenNow());
    expect(res.status).toBe(502);
    expect(typeof res.body.error).toBe('string');
  });

  it('rejects a cross-site request with 403', async () => {
    const { app, brevo } = setup();
    const res = await confirm(app, tokenNow(), 'https://evil.example');
    expect(res.status).toBe(403);
    expect(brevo.updateContact).not.toHaveBeenCalled();
  });

  it('has its own rate limit, separate from sign-up', async () => {
    const { app } = setup();
    for (let i = 0; i < 5; i += 1) await signup(app, { ...valid, email: `user${i}@example.com` });
    expect((await confirm(app, tokenNow())).status).toBe(200);
  });

  it('rate-limits the 6th confirm from one IP within 15 minutes', async () => {
    const { app } = setup();
    for (let i = 0; i < 5; i += 1) expect((await confirm(app, tokenNow())).status).toBe(200);
    const res = await confirm(app, tokenNow());
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ error: 'Too many requests. Please try again later.' });
  });
});

describe('saving users', () => {
  it('records a valid sign-up once, with the normalized email', async () => {
    const { app, users } = setup();
    await signup(app, { ...valid, email: '  Ana@Example.COM ' });
    expect(users.recordSignup).toHaveBeenCalledTimes(1);
    expect(users.recordSignup).toHaveBeenCalledWith({
      name: 'Ana Lopez',
      email: 'ana@example.com',
      heardFrom: 'youtube',
    });
  });

  it('does not record honeypot, invalid or forged sign-ups', async () => {
    const { app, users } = setup();
    await signup(app, { ...valid, hp_check: 'Bots Inc' });
    await signup(app, { ...valid, email: 'nope' });
    await signup(app, valid, 'https://evil.example');
    expect(users.recordSignup).not.toHaveBeenCalled();
  });

  it('still answers ok, and logs without the email, when the user store fails', async () => {
    const users = fakeUsers();
    users.recordSignup.mockRejectedValue(Object.assign(new Error('connect ECONNREFUSED ana@example.com'), { name: 'PrismaClientInitializationError' }));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { app, brevo } = setup(fakeBrevo(), users);
    const res = await signup(app);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(brevo.createContact).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).toContain('User store failed');
    expect(logged).not.toContain('ana@example.com');
    spy.mockRestore();
  });

  it('marks the user confirmed after Brevo confirms', async () => {
    const { app, users } = setup();
    const token = signToken('ana@example.com', config.tokenSecret, { now: NOW });
    const res = await request(app).post('/api/confirm').set('Origin', ORIGIN).send({ token });
    expect(res.status).toBe(200);
    expect(users.markConfirmed).toHaveBeenCalledWith('ana@example.com', new Date(NOW));
  });

  it('does not mark anyone confirmed when Brevo fails', async () => {
    const brevo = fakeBrevo();
    brevo.updateContact.mockRejectedValue(new BrevoError(500, 'boom'));
    const { app, users } = setup(brevo);
    const token = signToken('ana@example.com', config.tokenSecret, { now: NOW });
    await request(app).post('/api/confirm').set('Origin', ORIGIN).send({ token });
    expect(users.markConfirmed).not.toHaveBeenCalled();
  });

  it('still answers ok when marking confirmed fails', async () => {
    const users = fakeUsers();
    users.markConfirmed.mockRejectedValue(new Error('db down'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { app } = setup(fakeBrevo(), users);
    const token = signToken('ana@example.com', config.tokenSecret, { now: NOW });
    const res = await request(app).post('/api/confirm').set('Origin', ORIGIN).send({ token });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    spy.mockRestore();
  });
});

describe('logging', () => {
  const EMAIL = 'leak.me@example.com';

  function captureErrors() {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    return { spy, text: () => JSON.stringify(spy.mock.calls.map((call) => call.map((part) => (part instanceof Error ? { name: part.name, message: part.message, stack: part.stack, body: part.body } : part)))) };
  }

  it('does not log the raw body of a malformed sign-up request', async () => {
    const { spy, text } = captureErrors();
    const { app } = setup();
    const res = await request(app)
      .post('/api/signup')
      .set('Origin', ORIGIN)
      .set('content-type', 'application/json')
      .send(`{"email":"${EMAIL}"`);
    expect(res.status).toBe(400);
    expect(text()).not.toContain(EMAIL);
    spy.mockRestore();
  });

  it('does not log Brevo error text on a failed sign-up', async () => {
    const { spy, text } = captureErrors();
    const brevo = fakeBrevo();
    brevo.getContact.mockRejectedValue(new BrevoError(500, `Contact ${EMAIL} is blocked`));
    const { app } = setup(brevo);
    expect((await signup(app)).status).toBe(502);
    expect(spy).toHaveBeenCalled();
    expect(text()).not.toContain(EMAIL);
    spy.mockRestore();
  });

  it('does not log Brevo error text on a failed confirmation', async () => {
    const { spy, text } = captureErrors();
    const brevo = fakeBrevo();
    brevo.updateContact.mockRejectedValue(new BrevoError(500, `Contact ${EMAIL} is blocked`));
    const { app } = setup(brevo);
    const token = signToken('ana@example.com', config.tokenSecret, { now: NOW });
    expect((await request(app).post('/api/confirm').set('Origin', ORIGIN).send({ token })).status).toBe(502);
    expect(spy).toHaveBeenCalled();
    expect(text()).not.toContain(EMAIL);
    spy.mockRestore();
  });
});
