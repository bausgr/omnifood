// /api/admin/users: add, edit and delete administrator accounts. Mounted after requireAuth and
// requireAdmin in routes.js. The password is hashed here; the store never sees a plain password and
// nothing returned contains a hash.
import express from 'express';
import { AVATAR_FOLDERS } from './image-folders.js';
import { hashPassword, verifyPassword } from './passwords.js';
import { validatePassword } from './staff-user.js';
import { createValidator, flag, imagePath, text } from './validate.js';

const idOf = (value) => (/^\d{1,9}$/.test(value) ? Number(value) : null);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function email(value) {
  if (typeof value !== 'string' || !value.trim()) return { error: 'Email is required.' };
  const clean = value.trim().toLowerCase();
  if (clean.length > 254 || !EMAIL.test(clean)) return { error: 'Email must be a valid email address.' };
  return { value: clean };
}

function password(value) {
  const problem = validatePassword(value);
  return problem ? { error: problem } : { value };
}

const checks = {
  name: (value) => text(value, { field: 'name', name: 'Name', max: 80 }),
  email,
  password,
  // The optional photo, uploaded in the form first (see uploads.js).
  avatarUrl: (value, { images }) => imagePath(value, { field: 'avatarUrl', name: 'Photo', images, folders: AVATAR_FOLDERS, required: false }),
};
const validateCreate = createValidator(checks);
const validateEdit = createValidator({ ...checks, isActive: (value) => flag(value, { field: 'isActive', name: 'Active' }) });

const TAKEN = { error: 'Check the highlighted fields.', fields: { email: 'This email address is already used.' } };

// One line per change: who did what to whom, and which fields (names only, never values).
const audit = (action, actor, target, fields) => console.info(JSON.stringify({ audit: action, actor, target, ...(fields ? { fields } : {}), at: new Date().toISOString() }));

export function createUsersRouter({ staff, images }) {
  const router = express.Router();

  // Turns the errors the store can raise into answers; returns undefined once it has answered.
  async function guarded(res, action) {
    try {
      return await action();
    } catch (error) {
      if (error?.code === 'P2002') return void res.status(409).json(TAKEN);
      if (error?.code === 'LAST_ADMIN') {
        return void res.status(409).json({ error: 'This is the last active administrator, so it cannot be removed or deactivated.' });
      }
      if (error?.code === 'P2003') {
        return void res.status(409).json({ error: 'This account is still in use and cannot be deleted. Set it inactive instead.' });
      }
      throw error;
    }
  }

  // Changing an email or a password needs the acting administrator's own password (a stolen session
  // alone is not enough to take over accounts). Returns true after answering 400.
  async function refuseWithoutOwnPassword(req, res) {
    const given = req.body?.currentPassword;
    const hash = typeof given === 'string' && given ? await staff.passwordHashOf(req.user.id) : null;
    const message = typeof given !== 'string' || !given ? 'Enter your own password to confirm this change.' : !hash || !(await verifyPassword(hash, given)) ? 'Incorrect password.' : null;
    if (!message) return false;
    res.status(400).json({ error: 'Check the highlighted fields.', fields: { currentPassword: message } });
    return true;
  }

  router.get('/', async (req, res) => {
    res.json({ items: await staff.list() });
  });

  router.post('/', async (req, res) => {
    const result = validateCreate(req.body ?? {}, { images });
    if (result.fields) return res.status(400).json({ error: 'Check the highlighted fields.', fields: result.fields });
    const { password: plain, ...rest } = result.data;
    const item = await guarded(res, async () => staff.create({ ...rest, passwordHash: await hashPassword(plain) }));
    if (!item) return undefined;
    audit('user.create', req.user.id, item.id);
    return res.status(201).json({ item });
  });

  router.patch('/:id', async (req, res) => {
    const id = idOf(req.params.id);
    if (id === null) return res.status(404).json({ error: 'Not found' });
    const result = validateEdit(req.body ?? {}, { partial: true, images });
    if (result.fields) return res.status(400).json({ error: 'Check the highlighted fields.', fields: result.fields });
    const { password: plain, ...data } = result.data;
    const changed = Object.keys(result.data);
    if (changed.length === 0) return res.status(400).json({ error: 'Nothing to change.' });
    if (plain !== undefined || data.email !== undefined) {
      if (await refuseWithoutOwnPassword(req, res)) return undefined;
    }
    if (plain !== undefined) data.passwordHash = await hashPassword(plain);
    const target = await staff.get(id);
    if (!target) return res.status(404).json({ error: 'Not found' });
    if (data.isActive === false && target.isActive && id === req.user.id) {
      return res.status(409).json({ error: 'You cannot deactivate your own account.' });
    }
    let missing = false;
    const item = await guarded(res, async () => {
      const updated = await staff.update(id, data);
      missing = !updated;
      return updated;
    });
    if (missing) return res.status(404).json({ error: 'Not found' });
    if (!item) return undefined;
    audit('user.update', req.user.id, id, changed.sort());
    return res.json({ item });
  });

  router.delete('/:id', async (req, res) => {
    const id = idOf(req.params.id);
    if (id === null) return res.status(404).json({ error: 'Not found' });
    const target = await staff.get(id);
    if (!target) return res.status(404).json({ error: 'Not found' });
    if (id === req.user.id) return res.status(409).json({ error: 'You cannot delete your own account.' });
    let removed = false;
    const answered = await guarded(res, async () => {
      removed = await staff.remove(id);
      return true;
    });
    if (!answered) return undefined;
    if (!removed) return res.status(404).json({ error: 'Not found' });
    audit('user.delete', req.user.id, id);
    return res.status(204).end();
  });

  return router;
}
