// Loads the page content (everything database-driven on the home page) from Prisma.
// Takes a Prisma client so tests can pass a fake. Results are cached for `ttlMs`, so the
// database is not queried on every visit; if a reload fails, the last good copy is used.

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
    testimonials: testimonials.map((row) => ({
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
    planFeatures: planFeatures.map((row) => ({ icon: row.icon, title: row.title, description: row.description })),
  };
}

const EXPIRED = -Infinity;

export function createContentSource(prisma, { ttlMs = 60_000, now = Date.now } = {}) {
  let cached = null; // { value, loadedAt }
  let inFlight = null;
  let generation = 0; // bumped by invalidate(), so a load that started earlier is not trusted

  async function refresh() {
    const startedIn = generation;
    try {
      const value = await loadFromDatabase(prisma);
      // A load that began before an invalidate() may hold data from before the change:
      // use it for this request, but let the next request load again.
      cached = { value, loadedAt: startedIn === generation ? now() : EXPIRED };
      return value;
    } catch (error) {
      if (cached) {
        // Stale beats nothing. Wait one ttl before the next try, so a database outage
        // is not hit on every request.
        cached.loadedAt = now();
        return cached.value;
      }
      throw error;
    }
  }

  return {
    async load() {
      if (cached && now() - cached.loadedAt < ttlMs) return cached.value;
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
      if (cached) cached.loadedAt = EXPIRED;
    },
  };
}
