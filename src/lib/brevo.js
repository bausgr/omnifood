// Thin wrapper over the Brevo REST API v3 (https://developers.brevo.com).
// Uses Node's built-in fetch; fetchImpl is injectable for tests.

const BASE_URL = 'https://api.brevo.com/v3';

export class BrevoError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'BrevoError';
    this.status = status;
  }
}

function contactPath(email) {
  return `/contacts/${encodeURIComponent(email)}?identifierType=email_id`;
}

export function createBrevoClient({ apiKey, fetchImpl = fetch, timeoutMs = 8000 }) {
  async function request(method, path, body) {
    let response;
    try {
      response = await fetchImpl(`${BASE_URL}${path}`, {
        method,
        headers: {
          'api-key': apiKey,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new BrevoError(0, `Brevo request failed: ${error.message}`);
    }

    const text = await response.text();
    const data = text ? safeJson(text) : null;
    if (!response.ok) {
      const detail = data?.message ?? response.statusText ?? 'unknown error';
      throw new BrevoError(response.status, `Brevo ${method} ${path.split('?')[0].replace(/^\/contacts\/.+/, '/contacts/:email')} failed (${response.status}): ${detail}`);
    }
    return data;
  }

  return {
    async getContact(email) {
      try {
        const data = await request('GET', contactPath(email));
        return { attributes: data?.attributes ?? {}, listIds: data?.listIds ?? [] };
      } catch (error) {
        if (error instanceof BrevoError && error.status === 404) return null;
        throw error;
      }
    },

    async createContact({ email, attributes, listIds }) {
      await request('POST', '/contacts', { email, attributes, listIds });
    },

    async updateContact(email, attributes) {
      await request('PUT', contactPath(email), { attributes });
    },

    async sendEmail({ sender, to, subject, htmlContent }) {
      await request('POST', '/smtp/email', { sender, to, subject, htmlContent });
    },
  };
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
