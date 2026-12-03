// Loads the page content (everything database-driven on the home page) from Prisma.
// Takes a Prisma client so tests can pass a fake. Results are cached for `ttlMs`, so the
// database is not queried on every visit; if a reload fails, the last good copy is used for
// up to 15 minutes, and a failed load is not retried until one ttl has passed.

const byOrder = { orderBy: { sortOrder: 'asc' } };

async function loadFromDatabase(prisma) {
  const [features, steps, diets, recipes, testimonials, gallery, plans, planFeatures] = await Promise.all([
    prisma.feature.findMany(byOrder),
    prisma.howItWorksStep.findMany(byOrder),
    prisma.dietType.findMany(byOrder),
    prisma.recipe.findMany({ ...byOrder, include: { dietTypes: { include: { dietType: true } } } }),
    prisma.testimonial.findMany({ ...byOrder, where: { isShown: true }, include: { customer: true } }),
    prisma.testimonialImage.findMany(byOrder),
    prisma.pricing.findMany(byOrder),
    prisma.pricingFeature.findMany(byOrder),
  ]);

  return {
    features: features.map((row) => ({ name: row.name, logoUrl: row.logoUrl })),
    steps: steps.map((row) => ({ title: row.title, description: row.description, imageUrl: row.imageUrl })),
    diets: diets.map((row) => ({ title: row.title })),
    recipes: recipes.map((row) => ({
      title: row.title,
      imageUrl: row.imageUrl,
      calories: row.calories,
      nutriscore: row.nutriscore,
      rating: String(row.rating),
      ratingCount: row.ratingCount,
      dietTitles: [...row.dietTypes]
        .sort((a, b) => a.dietType.sortOrder - b.dietType.sortOrder)
        .map((link) => link.dietType.title),
    })),
    // A testimonial without a customer is skipped, so one bad row cannot fail the whole load.
    testimonials: testimonials
      .filter((row) => row.customer)
      .map((row) => ({
        description: row.description,
        customerName: row.customer.name,
        avatarUrl: row.customer.avatarUrl,
      })),
    gallery: gallery.map((row) => ({ imageUrl: row.imageUrl })),
    plans: plans.map((row) => ({
      title: row.title,
      price: String(row.price),
      subtitle: row.subtitle,
      attributes: Array.isArray(row.attributes) ? row.attributes.map(String) : [],
    })),
    planFeatures: planFeatures.map((row) => ({ title: row.title, description: row.description })),
  };
}

const EXPIRED = -Infinity;

// How long a copy may be served after its last good load while the database keeps failing.
// Older than this, load() rejects and the page falls back to its HTML backup.
const MAX_STALE_MS = 15 * 60_000;

export function createContentSource(prisma, { ttlMs = 60_000, maxStaleMs = MAX_STALE_MS, now = Date.now } = {}) {
  let cached = null; // { value, loadedAt (when to reload), dataAt (when the data was really loaded) }
  let failure = null; // { at, error } of the last failed load that left no usable copy
  let inFlight = null;
  let generation = 0; // bumped by invalidate(), so a load that started earlier is not trusted

  async function refresh() {
    const startedIn = generation;
    try {
      const value = await loadFromDatabase(prisma);
      // A load that began before an invalidate() may hold data from before the change:
      // use it for this request, but let the next request load again.
      cached = { value, loadedAt: startedIn === generation ? now() : EXPIRED, dataAt: now() };
      failure = null;
      return value;
    } catch (error) {
      if (cached && now() - cached.dataAt <= maxStaleMs) {
        // Stale beats nothing, for a while. Wait one ttl before the next try, so a database
        // outage is not hit on every request.
        cached.loadedAt = now();
        return cached.value;
      }
      // No copy, or one too old to trust: drop it and wait one ttl before trying again.
      cached = null;
      failure = { at: now(), error };
      throw error;
    }
  }

  return {
    async load() {
      if (cached && now() - cached.loadedAt < ttlMs) return cached.value;
      if (!cached && failure && now() - failure.at < ttlMs) throw failure.error;
      if (!inFlight) {
        const loading = refresh().finally(() => {
          if (inFlight === loading) inFlight = null;
        });
        inFlight = loading;
      }
      return inFlight;
    },

    // Called by the admin area after every saved change: the next page request reloads at once.
    invalidate() {
      generation += 1;
      inFlight = null;
      failure = null;
      if (cached) cached.loadedAt = EXPIRED;
    },
  };
}
