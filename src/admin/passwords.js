// Password hashing for the admin sign-in: argon2id through @node-rs/argon2
// (the `argon2` package needs C++ build tools that are not installed here).
import { hash, verify } from '@node-rs/argon2';

export function hashPassword(plain) {
  return hash(plain); // argon2id is the package default
}

// Verifying against this when the user or hash is unknown keeps the response time the same,
// so a request cannot tell registered emails from unknown ones.
const dummyHash = hashPassword('not-a-real-password');

export async function verifyPassword(storedHash, plain) {
  const target = storedHash ?? (await dummyHash);
  try {
    const matches = await verify(target, plain);
    return storedHash ? matches : false;
  } catch {
    // A malformed stored hash must read as "wrong password", not as a server error.
    return false;
  }
}
