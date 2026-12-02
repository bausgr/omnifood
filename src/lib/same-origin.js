// Rejects state-changing requests that don't come from our own page.
// Browsers always send Origin on POST fetches; a missing or foreign Origin is refused.
export function sameOrigin(baseUrl) {
  const allowed = new URL(baseUrl).origin;
  return (req, res, next) => {
    if (req.get('origin') !== allowed) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    next();
  };
}
