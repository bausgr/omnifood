// Creates or updates an admin-area login in the database named by DATABASE_URL.
//   node --env-file-if-exists=.env --import tsx scripts/create-user.js --email you@example.com --name "Your Name"
// The password is typed at a hidden prompt: never as an argument or an environment variable.
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { createPrisma } from '../src/db.js';
import { hashPassword } from '../src/admin/passwords.js';
import { upsertStaffUser, validatePassword } from '../src/admin/staff-user.js';

const databaseUrl = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
const prisma = databaseUrl ? createPrisma(databaseUrl) : null;

const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } });

function askHidden(question) {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    let answered = false;
    rl.on('close', () => {
      if (!answered) resolve(''); // cancelled (Ctrl+C, Ctrl+D or closed input): treated as an empty password
    });
    rl.question(question, (answer) => {
      answered = true;
      resolve(answer);
      rl.close();
      process.stdout.write('\n');
    });
    muted = true;
  });
}

try {
  if (!prisma) throw new Error('DATABASE_URL is not set (see .env.example).');
  if (!values.email || !values.name) throw new Error('Usage: node --env-file-if-exists=.env --import tsx scripts/create-user.js --email you@example.com --name "Your Name"');
  const password = await askHidden('Password (at least 12 characters, hidden): ');
  const problem = validatePassword(password);
  if (problem) throw new Error(problem);
  if ((await askHidden('Type the password again: ')) !== password) throw new Error('The two passwords do not match. Nothing was changed.');
  const { user, created } = await upsertStaffUser(prisma, {
    email: values.email,
    name: values.name,
    role: 'ADMIN',
    passwordHash: await hashPassword(password),
  });
  console.log(`${created ? 'Created' : 'Updated'} ${user.role} ${user.email}.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await prisma?.$disconnect();
}
