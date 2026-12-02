import { describe, it, expect } from 'vitest';
import { createBrevoClient, BrevoError } from '../src/lib/brevo.js';

function fakeFetch(responses) {
  const calls = [];
  const queue = [...responses];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : undefined });
    const { status = 200, body } = queue.shift() ?? {};
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  };
  return { fetchImpl, calls };
}

const BASE = 'https://api.brevo.com/v3';

describe('Brevo client', () => {
  it('looks up a contact by URL-encoded email', async () => {
    const { fetchImpl, calls } = fakeFetch([{ body: { attributes: { CONFIRMED: false }, listIds: [7] } }]);
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl });
    const contact = await brevo.getContact('me+test@gmail.com');
    expect(calls[0].url).toBe(`${BASE}/contacts/me%2Btest%40gmail.com?identifierType=email_id`);
    expect(calls[0].init.method).toBe('GET');
    expect(calls[0].init.headers['api-key']).toBe('k1');
    expect(contact).toEqual({ attributes: { CONFIRMED: false }, listIds: [7] });
  });

  it('returns null when the contact does not exist', async () => {
    const { fetchImpl } = fakeFetch([{ status: 404, body: { code: 'document_not_found', message: 'Contact does not exist' } }]);
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl });
    expect(await brevo.getContact('a@b.co')).toBeNull();
  });

  it('throws BrevoError with the status on other failures, without the API key', async () => {
    const { fetchImpl } = fakeFetch([{ status: 500, body: { message: 'boom' } }]);
    const brevo = createBrevoClient({ apiKey: 'secret-key-123', fetchImpl });
    const error = await brevo.getContact('a@b.co').catch((e) => e);
    expect(error).toBeInstanceOf(BrevoError);
    expect(error.status).toBe(500);
    expect(error.message).toContain('boom');
    expect(error.message).not.toContain('secret-key-123');
    expect(error.message).not.toContain('a%40b.co');
  });

  it('creates a contact', async () => {
    const { fetchImpl, calls } = fakeFetch([{ status: 201, body: { id: 1 } }]);
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl });
    await brevo.createContact({ email: 'a@b.co', attributes: { FIRSTNAME: 'Ana' }, listIds: [7] });
    expect(calls[0].url).toBe(`${BASE}/contacts`);
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].body).toEqual({ email: 'a@b.co', attributes: { FIRSTNAME: 'Ana' }, listIds: [7] });
  });

  it('updates contact attributes (204 resolves)', async () => {
    const { fetchImpl, calls } = fakeFetch([{ status: 204 }]);
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl });
    await expect(brevo.updateContact('me+test@gmail.com', { CONFIRMED: true })).resolves.toBeUndefined();
    expect(calls[0].url).toBe(`${BASE}/contacts/me%2Btest%40gmail.com?identifierType=email_id`);
    expect(calls[0].init.method).toBe('PUT');
    expect(calls[0].body).toEqual({ attributes: { CONFIRMED: true } });
  });

  it('throws BrevoError 404 when updating a missing contact', async () => {
    const { fetchImpl } = fakeFetch([{ status: 404, body: { message: 'Contact does not exist' } }]);
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl });
    const error = await brevo.updateContact('a@b.co', { CONFIRMED: true }).catch((e) => e);
    expect(error).toBeInstanceOf(BrevoError);
    expect(error.status).toBe(404);
  });

  it('sends a transactional email', async () => {
    const { fetchImpl, calls } = fakeFetch([{ status: 201, body: { messageId: '<x>' } }]);
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl });
    const email = {
      sender: { email: 's@example.com', name: 'Omnifood' },
      to: [{ email: 'a@b.co', name: 'Ana' }],
      subject: 'Hi',
      htmlContent: '<p>Hi</p>',
    };
    await brevo.sendEmail(email);
    expect(calls[0].url).toBe(`${BASE}/smtp/email`);
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].body).toEqual(email);
  });

  it('sends JSON headers on every request', async () => {
    const { fetchImpl, calls } = fakeFetch([{ body: {} }, { status: 201, body: {} }]);
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl });
    await brevo.getContact('a@b.co');
    await brevo.createContact({ email: 'a@b.co', attributes: {}, listIds: [7] });
    for (const { init } of calls) {
      expect(init.headers['content-type']).toBe('application/json');
      expect(init.headers.accept).toBe('application/json');
    }
  });

  it('wraps network failures in BrevoError with status 0', async () => {
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl: async () => { throw new TypeError('fetch failed'); } });
    const error = await brevo.getContact('a@b.co').catch((e) => e);
    expect(error).toBeInstanceOf(BrevoError);
    expect(error.status).toBe(0);
  });
});

describe('Brevo client timeout', () => {
  it('passes an abort signal and gives up after timeoutMs with BrevoError status 0', async () => {
    let signal;
    const fetchImpl = (url, init) => {
      signal = init.signal;
      return new Promise((resolve, reject) => {
        if (!signal) return; // never settles without a signal: the test then times out
        signal.addEventListener('abort', () => reject(signal.reason));
      });
    };
    const brevo = createBrevoClient({ apiKey: 'k1', fetchImpl, timeoutMs: 20 });
    const error = await brevo.getContact('a@b.co').catch((e) => e);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(error).toBeInstanceOf(BrevoError);
    expect(error.status).toBe(0);
  }, 1000);
});
