# Omnifood database: design

Approved by Chris on 2026-12-02 (schema in chat, admin details given afterwards).

## Intent

The site's texts and images move from `public/index.html` into PostgreSQL, so a later step can render the page from the database and an admin area can edit it. **This step builds the database only**: schema, migration, seed with today's page content, and saving new sign-ups as users. The page itself is not rendered from the database yet.

## Goals / non-goals

- Goals: Prisma 7 schema for the 10 tables below; a seed that reproduces the current page content; new sign-ups saved as `CUSTOMER` users; Ionicons installed locally (the `pricing_features.icon` column stores Ionicons names).
- Non-goals: rendering the page from the DB, an admin login or editing UI, tables for hero text, section headings, contact details, footer links, or the six hero customer photos (a later step), deployment.
- Anti-goals: the sign-up flow must never break because the database is down; a sign-up must never change an existing user's role or password; seeding must never delete sign-ups.

## Approaches considered

- **TypeScript for Prisma only (chosen):** Prisma 7's `prisma-client` generator emits TypeScript, and Node 22.12 cannot run `.ts`. Add `typescript` + `tsx`; only `src/db.ts`, `prisma.config.ts` and `prisma/seed*.ts` are TypeScript, the existing JS app stays JS (`tsx` runs both). Matches Chris's global stack (TypeScript, Prisma 7).
- Convert the whole project to TypeScript: contradicts the project's "plain JavaScript" rule and is far bigger.
- `prisma-client-js` generator (JS output): older generator, being phased out in Prisma 7; rejected.

## Decisions

- Snake_case tables/columns in the database (`@map`), camelCase in Prisma. `order` is a reserved SQL word, so the column is `sort_order`.
- Image columns store site-relative paths such as `img/meals/meal-1.jpg`; files stay in `public/img`.
- `features` = the "As featured in" logo strip (`name` is the publication, used as alt text). `pricing_features` = the four items under the plans (`icon` = Ionicons name).
- A recipe can have several diets via `recipe_diet_types`.
- `pricing.attributes` is a JSON array of strings; `**bold**` marks bold parts (escaped when rendered later); Starter keeps its empty 4th item `""`. `is_best_value` is true for Complete (Chris's schema had no badge yet: our guess).
- Sign-ups: stored as `User` (`role` defaults to `CUSTOMER`, `passwordHash` null) with `heard_from` and `confirmed_at`. Brevo stays the system that sends mail. A database failure during sign-up is logged and ignored (Brevo remains the source of truth for mail).
- Local database `omnifood` on Chris's local PostgreSQL, created by Chris. Runtime URL: `DATABASE_URL_POOLED || DATABASE_URL`; migrations: `DIRECT_URL || DATABASE_URL` (same convention as the admin panel project). Chris maintains `.env`; Claude never reads it.

## Schema (`prisma/schema.prisma`)

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/generated/prisma"
  moduleFormat = "esm"
}

datasource db {
  provider = "postgresql"   // URLs live in prisma.config.ts (Prisma 7)
}

enum Role {
  ADMIN
  CUSTOMER
}

model User {
  id           Int       @id @default(autoincrement())
  name         String
  email        String    @unique
  passwordHash String?   @map("password_hash")   // admins only, argon2id; null for customers
  role         Role      @default(CUSTOMER)
  avatarUrl    String?   @map("avatar_url")
  heardFrom    String?   @map("heard_from")      // sign-up form answer
  isActive     Boolean   @default(true) @map("is_active")
  confirmedAt  DateTime? @map("confirmed_at")
  createdAt    DateTime  @default(now()) @map("created_at")
  testimonials Testimonial[]
  @@map("users")
}

model Feature {                      // "As featured in" logos
  id        Int    @id @default(autoincrement())
  name      String
  logoUrl   String @map("logo_url")
  sortOrder Int    @map("sort_order")
  @@map("features")
}

model HowItWorksStep {
  id          Int    @id @default(autoincrement())
  title       String
  description String
  imageUrl    String @map("image_url")   // app screenshot
  sortOrder   Int    @map("sort_order")
  @@map("how_it_works")
}

model DietType {
  id        Int    @id @default(autoincrement())
  title     String @unique
  sortOrder Int    @map("sort_order")
  recipes   RecipeDietType[]
  @@map("diet_types")
}

model Recipe {
  id          Int     @id @default(autoincrement())
  title       String
  imageUrl    String  @map("image_url")
  calories    Int
  nutriscore  Int
  rating      Decimal @db.Decimal(2, 1)
  ratingCount Int     @map("rating_count")
  sortOrder   Int     @map("sort_order")
  dietTypes   RecipeDietType[]
  @@map("recipes")
}

model RecipeDietType {
  recipeId   Int      @map("recipe_id")
  dietTypeId Int      @map("diet_type_id")
  recipe     Recipe   @relation(fields: [recipeId], references: [id], onDelete: Cascade)
  dietType   DietType @relation(fields: [dietTypeId], references: [id], onDelete: Restrict)
  @@id([recipeId, dietTypeId])
  @@map("recipe_diet_types")
}

model Testimonial {
  id          Int     @id @default(autoincrement())
  customerId  Int     @map("customer_id")
  description String
  sortOrder   Int     @map("sort_order")
  isShown     Boolean @default(true) @map("is_shown")
  customer    User    @relation(fields: [customerId], references: [id], onDelete: Restrict)
  @@map("testimonials")
}

model TestimonialImage {             // the 12-photo gallery
  id        Int    @id @default(autoincrement())
  imageUrl  String @map("image_url")
  sortOrder Int    @map("sort_order")
  @@map("testimonials_images")
}

model Pricing {
  id          Int     @id @default(autoincrement())
  title       String
  price       Decimal @db.Decimal(10, 2)
  subtitle    String?
  attributes  Json
  isBestValue Boolean @default(false) @map("is_best_value")
  sortOrder   Int     @map("sort_order")
  @@map("pricing")
}

model PricingFeature {
  id          Int    @id @default(autoincrement())
  icon        String
  title       String
  description String
  sortOrder   Int    @map("sort_order")
  @@map("pricing_features")
}
```

## Seed content (from `public/index.html`; `sort_order` starts at 1 in page order)

- **users:** `Chris Vasdaris` `cvasdaris@gmail.com` ADMIN (no password yet, nothing logs in). CUSTOMERS with `@example.com` emails and avatars: Dave Bryson (`img/customers/dave.jpg`), Ben Hadley (`ben.jpg`), Steve Miller (`steve.jpg`), Hannah Smith (`hannah.jpg`).
- **features:** TechCrunch (`img/logos/techcrunch.png`), Business Insider (`business-insider.png`), The New York Times (`the-new-york-times.png`), Forbes (`forbes.png`), USA Today (`usa-today.png`).
- **how_it_works:** the 3 steps (titles and descriptions exactly as in `index.html`; images `img/app/app-screen-1..3.png`).
- **diet_types:** Vegetarian, Vegan, Pescatarian, Gluten-free, Lactose-free, Keto, Paleo, Low FODMAP, Kid-friendly.
- **recipes:** Japanese Gyozas (`img/meals/meal-1.jpg`, 650 cal, NutriScore 74, rating 4.9, 537 ratings; Vegetarian); Avocado Salad (`meal-2.jpg`, 400, 92, 4.8, 441; Vegan + Paleo).
- **testimonials:** the 4 quotes in `index.html`, linked to their customers, all shown.
- **testimonials_images:** `img/gallery/gallery-1..12.jpg`.
- **pricing:** Starter 399.00, subtitle `per month. That's just $13 per meal!`, attributes `["1 meal per day","Order from 11am to 9pm","Delivery is free",""]`, not best value. Complete 649.00, `per month. That's just $11 per meal!`, `["**2 meals** per day","Order **24/7**","Delivery is free","Get access to latest recipes"]`, best value.
- **pricing_features:** icons `infinite-outline`, `nutrition-outline`, `leaf-outline`, `pause-outline`; titles and texts as in `index.html`.
