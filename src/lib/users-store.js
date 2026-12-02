// Saves sign-ups in the database. Takes a Prisma client so tests can pass a fake.
// Brevo stays the system that sends mail; this only keeps our own record.

export function createUsersStore(prisma) {
  return {
    // Emails arrive already trimmed and lower-cased by validateSignup().
    // `update: {}` means an existing user (admins included) is never changed by a sign-up,
    // and the new row gets the schema defaults: role CUSTOMER, no password.
    async recordSignup({ name, email, heardFrom }) {
      await prisma.user.upsert({
        where: { email },
        update: {},
        create: { name, email, heardFrom },
      });
    },

    // The `confirmedAt: null` condition keeps the first confirmation time.
    async markConfirmed(email, at) {
      await prisma.user.updateMany({
        where: { email, confirmedAt: null },
        data: { confirmedAt: at },
      });
    },
  };
}
