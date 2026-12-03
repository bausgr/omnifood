// Generic list / create / edit / delete / reorder routes for one content block, mounted by
// src/admin/routes.js after requireAuth. Only a signed-in ADMIN gets here; every write is checked again.
import express from 'express';
import { requireAdmin } from './middleware.js';

const idOf = (value) => (/^\d{1,9}$/.test(value) ? Number(value) : null);

// `store` contract: list(), create(data), update(id, data) -> item | null, remove(id) -> boolean,
// reorder(ids). A block that cannot be reordered or deleted (customers) passes `reorderable: false` /
// `deletable: false`: those routes then do not exist. A store may throw an error with `code: 'IN_USE'`; that becomes a 409.
// `validate(body, { partial, images })` -> { data } | { fields }.
export function createBlockRouter({ store, validate, content, images, reorderable = true, deletable = true }) {
  const router = express.Router();

  // Everything but GET needs the ADMIN role (defence in depth: only ADMIN can sign in).
  router.use((req, res, next) => (req.method === 'GET' ? next() : requireAdmin(req, res, next)));

  // After a successful write the public page has to reload its content.
  const saved = () => content.invalidate();

  async function guarded(res, action) {
    try {
      return await action();
    } catch (error) {
      if (error?.code === 'IN_USE') {
        res.status(409).json({ error: error.message });
        return undefined;
      }
      // The store found a bad reference the validator cannot know about (for example a diet type that does not exist).
      if (error?.code === 'INVALID') {
        res.status(400).json({ error: 'Check the highlighted fields.', fields: error.fields ?? {} });
        return undefined;
      }
      throw error;
    }
  }

  router.get('/', async (req, res) => {
    res.json({ items: await store.list() });
  });

  router.post('/', async (req, res) => {
    const result = validate(req.body ?? {}, { partial: false, images });
    if (result.fields) return res.status(400).json({ error: 'Check the highlighted fields.', fields: result.fields });
    const item = await guarded(res, () => store.create(result.data));
    if (!item) return undefined;
    saved();
    return res.status(201).json({ item });
  });

  if (reorderable) router.put('/order', async (req, res) => {
    const ids = req.body?.ids;
    const current = (await store.list()).map((item) => item.id);
    const valid =
      Array.isArray(ids) &&
      ids.length === current.length &&
      ids.every((id) => Number.isInteger(id)) &&
      new Set(ids).size === ids.length &&
      ids.every((id) => current.includes(id));
    if (!valid) {
      return res.status(400).json({ error: 'The list changed. Reload the page and try again.' });
    }
    try {
      await store.reorder(ids);
    } catch (error) {
      // An item was deleted by someone else after the check above.
      if (error?.code === 'P2025') return res.status(400).json({ error: 'The list changed. Reload the page and try again.' });
      throw error;
    }
    saved();
    return res.status(204).end();
  });

  router.patch('/:id', async (req, res) => {
    const id = idOf(req.params.id);
    if (id === null) return res.status(404).json({ error: 'Not found' });
    const result = validate(req.body ?? {}, { partial: true, images });
    if (result.fields) return res.status(400).json({ error: 'Check the highlighted fields.', fields: result.fields });
    if (Object.keys(result.data).length === 0) return res.status(400).json({ error: 'Nothing to change.' });
    let missing = false;
    const item = await guarded(res, async () => {
      const updated = await store.update(id, result.data);
      missing = !updated;
      return updated;
    });
    if (missing) return res.status(404).json({ error: 'Not found' });
    if (!item) return undefined;
    saved();
    return res.json({ item });
  });

  if (deletable) router.delete('/:id', async (req, res) => {
    const id = idOf(req.params.id);
    if (id === null) return res.status(404).json({ error: 'Not found' });
    let removed = null;
    await guarded(res, async () => {
      removed = await store.remove(id);
    });
    if (res.headersSent) return undefined;
    if (!removed) return res.status(404).json({ error: 'Not found' });
    saved();
    return res.status(204).end();
  });

  return router;
}
