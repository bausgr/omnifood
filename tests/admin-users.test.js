import { describe, it, expect, vi } from 'vitest';
import { createStaffStore } from '../src/admin/staff-store.js';
import { hashPassword } from '../src/admin/passwords.js';
import { TEST_PASSWORD, adminApp, adminClient, prismaError } from './admin-helpers.js';

const rows = () => [
  { id: 1, name: 'Ada Admin', email: 'admin@example.com', role: 'ADMIN', isActive: true, createdAt: new Date('2026-01-01') },
  { id: 5, name: 'Bo Second', email: 'bo@example.com', role: 'ADMIN', isActive: true, createdAt: new Date('2026-02-01') },
];

// In-memory stand-in for createStaffStore(prisma).
function fakeStaff(initial = rows()) {
  const items = initial.map((row) => ({ ...row }));
  let nextId = 20;
  const taken = (email, except) => items.some((row) => row.email === email && row.id !== except);
  const activeAdminsExcept = (id) => items.filter((row) => row.role === 'ADMIN' && row.isActive && row.id !== id).length;
  // The real store checks "another active admin remains" inside its transaction (locking the admin rows); the fake mimics the outcome.
  const guard = (id) => {
    const row = items.find((item) => item.id === id);
    if (row && row.role === 'ADMIN' && row.isActive && activeAdminsExcept(id) === 0) throw Object.assign(new Error('last admin'), { code: 'LAST_ADMIN' });
  };
  return {
    items,
    list: vi.fn(async () => items.map((row) => ({ ...row }))),
    get: vi.fn(async (id) => items.find((row) => row.id === id) ?? null),
    create: vi.fn(async ({ name, email }) => {
      if (taken(email)) throw prismaError('P2002');
      const row = { id: nextId++, name, email, role: 'ADMIN', isActive: true, createdAt: new Date() };
      items.push(row);
      return { ...row };
    }),
    update: vi.fn(async (id, data) => {
      const row = items.find((item) => item.id === id);
      if (!row) return null;
      if (data.email && taken(data.email, id)) throw prismaError('P2002');
      if (data.isActive === false) guard(id);
      const visible = { ...data };
      delete visible.passwordHash; // the real store never returns the hash
      Object.assign(row, visible);
      return { ...row };
    }),
    remove: vi.fn(async (id) => {
      const index = items.findIndex((row) => row.id === id);
      if (index === -1) return false;
      guard(id);
      items.splice(index, 1);
      return true;
    }),
    passwordHashOf: vi.fn(async () => await hashPassword(TEST_PASSWORD)),
  };
}

const VALID = { name: ' Cy New ', email: ' Cy@Example.com ', password: 'a-long-password-12' };

async function setup(staff = fakeStaff()) {
  const { app } = adminApp({ staff });
  const client = await adminClient(app);
  await client.login('admin@example.com'); // user id 1
  return { client, staff, app };
}

describe('/api/admin/users', () => {
  it('needs a signed-in administrator', async () => {
    const { app } = adminApp({ staff: fakeStaff() });
    const anonymous = await adminClient(app);
    expect((await anonymous.get('/api/admin/users')).status).toBe(401);
    expect((await anonymous.post('/api/admin/users', VALID)).status).toBe(401);
  });

  it('lists the administrator accounts, never a password hash', async () => {
    const { client } = await setup();
    const res = await client.get('/api/admin/users');
    expect(res.status).toBe(200);
    expect(res.body.items.map((item) => item.email)).toEqual(['admin@example.com', 'bo@example.com']);
    for (const item of res.body.items) expect(Object.keys(item).sort()).toEqual(['createdAt', 'email', 'id', 'isActive', 'name', 'role']);
  });

  it('creates an ADMIN with a trimmed name, lower-cased email and an argon2id hash', async () => {
    const { client, staff } = await setup();
    const res = await client.post('/api/admin/users', VALID);
    expect(res.status).toBe(201);
    expect(res.body.item).toMatchObject({ name: 'Cy New', email: 'cy@example.com', role: 'ADMIN', isActive: true });
    const data = staff.create.mock.calls[0][0];
    expect(data.name).toBe('Cy New');
    expect(data.email).toBe('cy@example.com');
    expect(data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(res.body)).not.toContain('argon2');
  });

  it.each([
    ['name', '  '],
    ['name', 'a'.repeat(81)],
    ['email', 'not-an-email'],
    ['email', `${'a'.repeat(250)}@b.co`],
    ['email', ''],
    ['password', 'short'],
    ['password', 'a'.repeat(201)],
    ['password', 12345678901234],
  ])('refuses %s = %j with a message on that field and creates nothing', async (field, value) => {
    const { client, staff } = await setup();
    const res = await client.post('/api/admin/users', { ...VALID, [field]: value });
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeTruthy();
    expect(staff.create).not.toHaveBeenCalled();
  });

  it('stores an optional photo from the user folders, and refuses one from another section', async () => {
    const { client, staff } = await setup();
    expect((await client.post('/api/admin/users', { ...VALID, avatarUrl: 'img/customers/ben.jpg' })).status).toBe(201);
    expect(staff.create.mock.calls[0][0].avatarUrl).toBe('img/customers/ben.jpg');
    const bad = await client.post('/api/admin/users', { ...VALID, email: 'dd@example.com', avatarUrl: 'img/logos/forbes.png' });
    expect(bad.status).toBe(400);
    expect(bad.body.fields.avatarUrl).toBeTruthy();
    expect((await client.patch('/api/admin/users/5', { avatarUrl: '' })).status).toBe(200);
    expect(staff.update.mock.calls.at(-1)).toEqual([5, { avatarUrl: null }]);
  });

  it('ignores a role sent by the form: every account created here is an ADMIN', async () => {
    const { client, staff } = await setup();
    await client.post('/api/admin/users', { ...VALID, role: 'CUSTOMER' });
    expect(staff.create.mock.calls[0][0]).not.toHaveProperty('role');
  });

  it('answers 409 for an email that is already taken', async () => {
    const { client } = await setup();
    const res = await client.post('/api/admin/users', { ...VALID, email: 'BO@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.fields.email).toMatch(/already/i);
  });

  it('edits only the fields that were sent, and the password is optional', async () => {
    const { client, staff } = await setup();
    const res = await client.patch('/api/admin/users/5', { name: 'Bo Renamed' });
    expect(res.status).toBe(200);
    expect(staff.update.mock.calls[0]).toEqual([5, { name: 'Bo Renamed' }]);
    const withPassword = await client.patch('/api/admin/users/5', { password: 'another-long-pass-9', currentPassword: TEST_PASSWORD });
    expect(withPassword.status).toBe(200);
    expect(staff.update.mock.calls[1][1].passwordHash).toMatch(/^\$argon2id\$/);
    expect(staff.update.mock.calls[1][1]).not.toHaveProperty('password');
    expect(staff.update.mock.calls[1][1]).not.toHaveProperty('currentPassword');
  });

  it('refuses an empty edit, a bad field, an unknown id and a duplicate email', async () => {
    const { client } = await setup();
    expect((await client.patch('/api/admin/users/5', {})).status).toBe(400);
    expect((await client.patch('/api/admin/users/5', { password: 'short' })).status).toBe(400);
    expect((await client.patch('/api/admin/users/5', { isActive: 'no' })).status).toBe(400);
    expect((await client.patch('/api/admin/users/999', { name: 'X' })).status).toBe(404);
    expect((await client.patch('/api/admin/users/abc', { name: 'X' })).status).toBe(404);
    expect((await client.patch('/api/admin/users/5', { email: 'admin@example.com', currentPassword: TEST_PASSWORD })).status).toBe(409);
  });

  it('does not let you deactivate or delete your own account', async () => {
    const { client, staff } = await setup();
    const off = await client.patch('/api/admin/users/1', { isActive: false });
    expect(off.status).toBe(409);
    expect(off.body.error).toMatch(/your own/i);
    expect((await client.delete('/api/admin/users/1')).status).toBe(409);
    expect(staff.items.find((row) => row.id === 1).isActive).toBe(true);
    // renaming yourself is fine
    expect((await client.patch('/api/admin/users/1', { name: 'Ada A.' })).status).toBe(200);
  });

  it('never lets the last active administrator be deactivated or deleted', async () => {
    const { client, staff } = await setup();
    staff.items.find((row) => row.id === 1).isActive = false; // the signed-in admin is switched off elsewhere: 5 is the only active one left
    const off = await client.patch('/api/admin/users/5', { isActive: false });
    expect(off.status).toBe(409);
    expect(off.body.error).toMatch(/last/i);
    const del = await client.delete('/api/admin/users/5');
    expect(del.status).toBe(409);
    expect(del.body.error).toMatch(/last/i);
    expect(staff.items.find((row) => row.id === 5).isActive).toBe(true);
  });

  it('deletes another account', async () => {
    const { client, staff } = await setup();
    expect((await client.delete('/api/admin/users/5')).status).toBe(204);
    expect(staff.items.map((row) => row.id)).toEqual([1]);
    expect((await client.delete('/api/admin/users/5')).status).toBe(404);
  });

  it('explains, with 409, that an account used by a testimonial cannot be deleted', async () => {
    const { client, staff } = await setup();
    staff.remove.mockRejectedValueOnce(prismaError('P2003'));
    const res = await client.delete('/api/admin/users/5');
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/inactive/i);
  });

  it('asks for your own password before changing an email or a password, and only then', async () => {
    const { client, staff } = await setup();
    for (const change of [{ email: 'new@example.com' }, { password: 'another-long-pass-9' }]) {
      const missing = await client.patch('/api/admin/users/5', change);
      expect(missing.status).toBe(400);
      expect(missing.body.fields.currentPassword).toBeTruthy();
      const wrong = await client.patch('/api/admin/users/5', { ...change, currentPassword: 'not-my-password-1' });
      expect(wrong.status).toBe(400);
      expect(wrong.body.fields.currentPassword).toMatch(/incorrect/i);
    }
    expect(staff.update).not.toHaveBeenCalled();
    // a rename or switching an account off needs no password
    expect((await client.patch('/api/admin/users/5', { name: 'Fine' })).status).toBe(200);
  });

  it('writes an audit line for every add, change and delete: who, whom, what, never values', async () => {
    const log = vi.spyOn(console, 'info').mockImplementation(() => {});
    try {
      const { client } = await setup();
      await client.post('/api/admin/users', VALID);
      await client.patch('/api/admin/users/5', { password: 'another-long-pass-9', name: 'Zed', currentPassword: TEST_PASSWORD });
      await client.delete('/api/admin/users/5');
      const lines = log.mock.calls.map(([line]) => JSON.parse(line));
      expect(lines.map((line) => line.audit)).toEqual(['user.create', 'user.update', 'user.delete']);
      expect(lines[1]).toMatchObject({ actor: 1, target: 5, fields: ['name', 'password'] });
      expect(lines[2]).toMatchObject({ actor: 1, target: 5 });
      const all = log.mock.calls.map(([line]) => line).join('');
      expect(all).not.toContain('another-long-pass-9');
      expect(all).not.toContain(TEST_PASSWORD);
      expect(all).not.toContain('argon2');
    } finally {
      log.mockRestore();
    }
  });

  it('keeps the CSRF rule: a write without the token is refused', async () => {
    const { app } = await setup();
    const client = await adminClient(app);
    await client.login('admin@example.com');
    const res = await client.agent.post('/api/admin/users').send(VALID);
    expect(res.status).toBe(403);
  });
});

describe('createStaffStore', () => {
  function fakePrisma() {
    const prisma = {
      user: {
        findMany: vi.fn(async () => []),
        findFirst: vi.fn(async () => ({ id: 5 })),
        create: vi.fn(async ({ data }) => ({ id: 20, createdAt: new Date(), ...data })),
        update: vi.fn(async ({ where, data }) => ({ id: where.id, name: 'x', email: 'x@y.z', role: 'ADMIN', isActive: true, createdAt: new Date(), ...data })),
        delete: vi.fn(async () => ({})),
        count: vi.fn(async () => 2),
      },
      refreshToken: { updateMany: vi.fn(async () => ({ count: 1 })) },
      $queryRaw: vi.fn(async () => []),
    };
    prisma.$transaction = vi.fn(async (work) => (typeof work === 'function' ? work(prisma) : Promise.all(work)));
    return prisma;
  }

  it('lists only ADMIN rows, selecting no password hash', async () => {
    const prisma = fakePrisma();
    await createStaffStore(prisma).list();
    const query = prisma.user.findMany.mock.calls[0][0];
    expect(query.where).toEqual({ role: { in: ['ADMIN'] } });
    expect(query.select.passwordHash).toBeUndefined();
    expect(query.select).toMatchObject({ id: true, name: true, email: true, role: true, isActive: true, createdAt: true });
  });

  it('creates the row as an active ADMIN', async () => {
    const prisma = fakePrisma();
    await createStaffStore(prisma).create({ name: 'Cy', email: 'cy@example.com', passwordHash: 'h' });
    expect(prisma.user.create.mock.calls[0][0].data).toEqual({ name: 'Cy', email: 'cy@example.com', passwordHash: 'h', avatarUrl: null, role: 'ADMIN', isActive: true });
  });

  it('signs the person out everywhere after a new password or a deactivation, but not after a rename', async () => {
    const prisma = fakePrisma();
    const store = createStaffStore(prisma);
    await store.update(5, { name: 'New name' });
    expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    await store.update(5, { passwordHash: 'h' });
    await store.update(5, { isActive: false });
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.refreshToken.updateMany.mock.calls[0][0].where).toEqual({ userId: 5, revokedAt: null });
  });

  it('only touches staff rows, never a customer', async () => {
    const prisma = fakePrisma();
    prisma.user.findFirst.mockResolvedValue(null);
    const store = createStaffStore(prisma);
    expect(await store.update(9, { name: 'x' })).toBeNull();
    expect(await store.remove(9)).toBe(false);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.delete).not.toHaveBeenCalled();
    expect(prisma.user.findFirst.mock.calls[0][0].where).toMatchObject({ id: 9, role: { in: ['ADMIN'] } });
  });

  it('locks the active administrator rows before counting, so two admins cannot remove each other at once', async () => {
    const prisma = fakePrisma();
    prisma.user.findFirst.mockResolvedValue({ id: 5, role: 'ADMIN', isActive: true });
    prisma.user.count.mockResolvedValue(1);
    await createStaffStore(prisma).update(5, { isActive: false });
    const lockOrder = prisma.$queryRaw.mock.invocationCallOrder[0];
    expect(lockOrder).toBeLessThan(prisma.user.count.mock.invocationCallOrder[0]);
    expect(lockOrder).toBeLessThan(prisma.user.update.mock.invocationCallOrder[0]);
    expect(prisma.user.count.mock.calls[0][0].where).toEqual({ role: 'ADMIN', isActive: true, id: { not: 5 } });
  });

  it('refuses with LAST_ADMIN, and changes nothing, when no other active administrator remains', async () => {
    const prisma = fakePrisma();
    prisma.user.findFirst.mockResolvedValue({ id: 5, role: 'ADMIN', isActive: true });
    prisma.user.count.mockResolvedValue(0);
    const store = createStaffStore(prisma);
    await expect(store.update(5, { isActive: false })).rejects.toMatchObject({ code: 'LAST_ADMIN' });
    await expect(store.remove(5)).rejects.toMatchObject({ code: 'LAST_ADMIN' });
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it('does not lock or count for an ordinary edit, or for an account that is already off', async () => {
    const prisma = fakePrisma();
    prisma.user.findFirst.mockResolvedValue({ id: 5, role: 'ADMIN', isActive: true });
    const store = createStaffStore(prisma);
    await store.update(5, { name: 'New' });
    prisma.user.findFirst.mockResolvedValue({ id: 5, role: 'ADMIN', isActive: false });
    await store.remove(5);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.user.count).not.toHaveBeenCalled();
  });

  it('signs the person out everywhere when their email changes too', async () => {
    const prisma = fakePrisma();
    await createStaffStore(prisma).update(5, { email: 'new@example.com' });
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(1);
  });

  it('can read the password hash of one account for the confirm-with-your-password step', async () => {
    const prisma = fakePrisma();
    prisma.user.findUnique = vi.fn(async () => ({ passwordHash: 'h' }));
    expect(await createStaffStore(prisma).passwordHashOf(1)).toBe('h');
    expect(prisma.user.findUnique.mock.calls[0][0].select).toEqual({ passwordHash: true });
  });
});
