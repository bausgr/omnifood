// Shared setup for the admin area tests: fake stores and a browser-like client.
import { vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/admin/passwords.js';
import { fakeUsers, testConfig } from './helpers.js';

export const TEST_PASSWORD = 'correct-horse-12';
const testHash = await hashPassword(TEST_PASSWORD);

export function adminUsers() {
  const base = { passwordHash: testHash, isActive: true };
  return [
    { id: 1, name: 'Ada Admin', email: 'admin@example.com', role: 'ADMIN', ...base },
    { id: 2, name: 'Vic Viewer', email: 'viewer@example.com', role: 'VIEWER', ...base },
    { id: 3, name: 'Cy Customer', email: 'customer@example.com', role: 'CUSTOMER', ...base },
    { id: 4, name: 'Ina Inactive', email: 'inactive@example.com', role: 'ADMIN', ...base, isActive: false },
    { id: 5, name: 'Nora NoPassword', email: 'nopassword@example.com', role: 'ADMIN', ...base, passwordHash: null },
  ];
}

// In-memory stand-in for createAuthStore(prisma).
export function fakeAuthStore(users = adminUsers()) {
  const tokens = [];
  let nextId = 1;
  const withUser = (token) => (token ? { ...token, user: users.find((user) => user.id === token.userId) } : null);
  return {
    users,
    tokens,
    findUserByEmail: async (email) => users.find((user) => user.email === email) ?? null,
    findUserById: async (id) => users.find((user) => user.id === id) ?? null,
    saveRefreshToken: async ({ userId, tokenHash, expiresAt, createdAt = new Date() }) => {
      tokens.push({ id: nextId++, userId, tokenHash, expiresAt, createdAt, revokedAt: null });
    },
    findRefreshToken: async (tokenHash) => withUser(tokens.find((token) => token.tokenHash === tokenHash)),
    revokeRefreshToken: async (tokenHash) => {
      const token = tokens.find((item) => item.tokenHash === tokenHash && !item.revokedAt);
      if (!token) return false;
      token.revokedAt = new Date();
      return true;
    },
    revokeAllRefreshTokens: async (userId) => {
      for (const token of tokens) if (token.userId === userId && !token.revokedAt) token.revokedAt = new Date();
    },
  };
}

export function prismaError(code) {
  return Object.assign(new Error(`Prisma ${code}`), { code });
}

// In-memory stand-in for one Prisma model delegate (findMany/aggregate/create/update/delete/count).
export function fakeModel(rows) {
  const items = rows.map((row) => ({ ...row }));
  let nextId = Math.max(0, ...items.map((row) => row.id)) + 1;
  return {
    rows: items,
    findMany: vi.fn(async () => [...items].sort((a, b) => a.sortOrder - b.sortOrder).map((row) => ({ ...row }))),
    aggregate: vi.fn(async () => ({ _max: { sortOrder: items.length ? Math.max(...items.map((row) => row.sortOrder)) : null } })),
    create: vi.fn(async ({ data }) => {
      const row = { id: nextId++, ...data };
      items.push(row);
      return { ...row };
    }),
    update: vi.fn(async ({ where, data }) => {
      const row = items.find((item) => item.id === where.id);
      if (!row) throw prismaError('P2025');
      Object.assign(row, data);
      return { ...row };
    }),
    delete: vi.fn(async ({ where }) => {
      const index = items.findIndex((item) => item.id === where.id);
      if (index === -1) throw prismaError('P2025');
      return items.splice(index, 1)[0];
    }),
    count: vi.fn(async () => items.length),
  };
}

// A fake Prisma client made of fake models: fakePrisma({ feature: [rows], ... }).
export function fakePrisma(models = {}) {
  const prisma = {};
  for (const [name, rows] of Object.entries(models)) prisma[name] = fakeModel(rows);
  prisma.$transaction = vi.fn(async (work) => (typeof work === 'function' ? work(prisma) : Promise.all(work)));
  return prisma;
}

// A fresh app per call: each app has its own in-memory rate-limit counters.
// `clock` ({ time }) replaces Date.now so tests can move time forward.
export function adminApp({ auth = fakeAuthStore(), store = {}, staff, content, clock } = {}) {
  const contentSource = content ?? { load: async () => null, invalidate: vi.fn() };
  const now = clock ? () => clock.time : Date.now;
  const app = createApp({ config: testConfig(), brevo: null, users: fakeUsers(), content: contentSource, admin: { auth, store, staff }, now });
  return { app, auth, store, content: contentSource };
}

// A browser-like client: keeps cookies and sends the CSRF header the page script would send.
export async function adminClient(app) {
  const agent = request.agent(app);
  const first = await agent.get('/api/admin/auth/me'); // 401, but it hands out the csrf_token cookie
  const csrf = /csrf_token=([^;]+)/.exec(first.headers['set-cookie']?.join(';') ?? '')?.[1];
  const withCsrf = (req) => req.set('X-CSRF-Token', csrf);
  return {
    agent,
    csrf,
    get: (url) => agent.get(url),
    post: (url, body) => withCsrf(agent.post(url)).send(body),
    patch: (url, body) => withCsrf(agent.patch(url)).send(body),
    put: (url, body) => withCsrf(agent.put(url)).send(body),
    delete: (url) => withCsrf(agent.delete(url)),
    login: (email = 'admin@example.com', extra = {}) =>
      withCsrf(agent.post('/api/admin/auth/login')).send({ email, password: TEST_PASSWORD, ...extra }),
  };
}
