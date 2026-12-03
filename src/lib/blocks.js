// Renders the database-driven blocks of the home page. Each function returns the markup of the
// repeated items only (the wrapper stays in src/page/index.html) and copies today's markup there,
// so the page looks the same whether it comes from the database or from the HTML backup.
// Every database string is escaped; the only markup built from data is **bold** -> <strong>.
import { escapeHtml as esc } from './escape.js';
import { blobImagePath } from './image-url.js';

const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// Image paths and icon names come from the database, so they are checked, not just escaped:
// a path like "/evil.com/x.png" would become the protocol-relative "//evil.com/x.png".
// Only plain relative paths made of letters, digits, _ - . / are allowed (no "..", no "//").
// A bad value makes its block throw, and render-page.js then keeps that block's HTML backup.
const SAFE_PATH = /^(?!.*\.\.)(?!.*\/\/)[A-Za-z0-9][A-Za-z0-9_\-./]*$/;
const isSafePath = (path) => typeof path === 'string' && SAFE_PATH.test(path);
// The admin area checks image fields with the same rule, so it can never store a path the page would refuse.
export const isSafeImagePath = isSafePath;

function img(path) {
  if (blobImagePath(path)) return esc(path); // a full Vercel Blob URL (see image-url.js)
  if (!isSafePath(path)) throw new Error('Invalid image path');
  return esc(`/${path}`);
}

// The icons of the "Both plans include" list are fixed on the page, chosen by position (the admin
// only edits title, text and order). Items beyond the fourth get the neutral last icon.
const PLAN_FEATURE_ICONS = ['infinite-outline', 'nutrition-outline', 'leaf-outline', 'pause-outline'];
const PLAN_FEATURE_FALLBACK_ICON = 'checkmark-outline';

function formatPrice(price) {
  const number = Number(price);
  return Number.isInteger(number) ? String(number) : number.toFixed(2);
}

// "**2 meals** per day" -> "<strong>2 meals</strong> per day" (escaped first, so data can't add tags)
const withBold = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

const listItem = (icon, inner) =>
  `<li class="list-item"><ion-icon class="list-icon" name="${icon}"></ion-icon>${inner}</li>`;

const stepText = (step, index) => `<div class="step-text-box">
  <p class="step-number">${String(index + 1).padStart(2, '0')}</p>
  <h3 class="heading-tertiary">${esc(step.title)}</h3>
  <p class="step-description">${esc(step.description)}</p>
</div>`;

const stepImage = (step) => `<div class="step-img-box">
  <img src="${img(step.imageUrl)}" class="step-img" alt="${esc(`Omnifood app: ${step.title}`)}" />
</div>`;

const meal = (recipe) => `<div class="meal">
  <img src="${img(recipe.imageUrl)}" class="meal-img" alt="${esc(recipe.title)}" />
  <div class="meal-content">
    <div class="meal-tags">${recipe.dietTitles
      .map((title) => `<span class="tag tag--${slug(title)}">${esc(title)}</span>`)
      .join('')}</div>
    <p class="meal-title">${esc(recipe.title)}</p>
    <ul class="meal-attributes">
      <li class="meal-attribute"><ion-icon class="meal-icon" name="flame-outline"></ion-icon><span><strong>${esc(recipe.calories)}</strong> calories</span></li>
      <li class="meal-attribute"><ion-icon class="meal-icon" name="restaurant-outline"></ion-icon><span>NutriScore &reg; <strong>${esc(recipe.nutriscore)}</strong></span></li>
      <li class="meal-attribute"><ion-icon class="meal-icon" name="star-outline"></ion-icon><span><strong>${esc(recipe.rating)}</strong> rating (${esc(recipe.ratingCount)})</span></li>
    </ul>
  </div>
</div>`;

const testimonial = (item) => `<figure class="testimonial">
  ${
    isSafePath(item.avatarUrl)
      ? `<img class="testimonial-img" alt="${esc(`Photo of customer ${item.customerName}`)}" src="${img(item.avatarUrl)}" />`
      : ''
  }
  <blockquote class="testimonial-text">${esc(item.description)}</blockquote>
  <p class="testimonial-name">&mdash; ${esc(item.customerName)}</p>
</figure>`;

const plan = (item) => `<div class="pricing-plan pricing-plan--${slug(item.title)}">
  <header class="plan-header">
    <p class="plan-name">${esc(item.title)}</p>
    <p class="plan-price"><span>$</span>${esc(formatPrice(item.price))}</p>
    ${item.subtitle ? `<p class="plan-text">${esc(item.subtitle)}</p>` : ''}
  </header>
  <ul class="list">
    ${item.attributes
      .map((text) => (text === '' ? listItem('close-outline', '') : listItem('checkmark-outline', `<span>${withBold(text)}</span>`)))
      .join('\n    ')}
  </ul>
  <div class="plan-sign-up">
    <a href="#cta" class="btn btn--full">Start eating well</a>
  </div>
</div>`;

const planFeature = (item, index) => `<div class="feature">
  <ion-icon class="feature-icon" name="${PLAN_FEATURE_ICONS[index] ?? PLAN_FEATURE_FALLBACK_ICON}"></ion-icon>
  <p class="feature-title">${esc(item.title)}</p>
  <p class="feature-text">${esc(item.description)}</p>
</div>`;

export const renderBlocks = {
  features: (c) => c.features.map((item) => `<img src="${img(item.logoUrl)}" alt="${esc(`${item.name} logo`)}" />`).join('\n'),
  steps: (c) =>
    c.steps.map((step, index) => (index % 2 === 0 ? `${stepText(step, index)}\n${stepImage(step)}` : `${stepImage(step)}\n${stepText(step, index)}`)).join('\n'),
  diets: (c) => c.diets.map((diet) => listItem('checkmark-outline', `<span>${esc(diet.title)}</span>`)).join('\n'),
  meals: (c) => c.recipes.map(meal).join('\n'),
  testimonials: (c) => c.testimonials.map(testimonial).join('\n'),
  gallery: (c) =>
    c.gallery
      .map((item) => `<figure class="gallery-item">\n  <img src="${img(item.imageUrl)}" alt="Photo of beautifully arranged food" />\n</figure>`)
      .join('\n'),
  plans: (c) => c.plans.map(plan).join('\n'),
  'plan-features': (c) => c.planFeatures.map(planFeature).join('\n'),
};

// Which content list feeds which block.
const SOURCE = {
  features: 'features',
  steps: 'steps',
  diets: 'diets',
  meals: 'recipes',
  testimonials: 'testimonials',
  gallery: 'gallery',
  plans: 'plans',
  'plan-features': 'planFeatures',
};

export function blockHasData(name, content) {
  const list = content[SOURCE[name]];
  return Array.isArray(list) && list.length > 0;
}
