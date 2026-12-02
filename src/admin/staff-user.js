// Creates or updates an admin-area login (ADMIN). Used by scripts/create-user.js.
// Takes a Prisma client so tests can pass a fake.
const STAFF_ROLES = ['ADMIN'];
// Rows with the retired VIEWER demo role may still exist; they can be promoted or renamed, never created.
const EXISTING_STAFF_ROLES = ['ADMIN', 'VIEWER'];

// null when fine, else the message to show.
export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12) return 'The password needs at least 12 characters.';
  if (password.length > 200) return 'The password can be at most 200 characters.';
  return null;
}

export async function upsertStaffUser(prisma, { email, name, role, passwordHash }) {
  if (!STAFF_ROLES.includes(role)) throw new Error(`The role must be ${STAFF_ROLES.join(' or ')}.`);
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254) throw new Error('Enter a valid email address.');
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length > 80) throw new Error('The name is required (at most 80 characters).');

  const existing = await prisma.user.findUnique({ where: { email: cleanEmail } });
  if (!existing) {
    const user = await prisma.user.create({ data: { email: cleanEmail, name: cleanName, role, passwordHash, isActive: true } });
    return { user, created: true };
  }
  if (!EXISTING_STAFF_ROLES.includes(existing.role)) throw new Error('That email belongs to a customer account; use another email.');

  // Only these fields change; a new password signs the person out everywhere.
  const user = await prisma.user.update({ where: { id: existing.id }, data: { name: cleanName, role, passwordHash, isActive: true } });
  await prisma.refreshToken.updateMany({ where: { userId: existing.id, revokedAt: null }, data: { revokedAt: new Date() } });
  return { user, created: false };
}
