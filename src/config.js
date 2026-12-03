// Reads and checks the environment once at startup, so a missing or bad
// variable stops the server with a clear message instead of failing later.

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function loadConfig(env = process.env) {
  const problems = [];
  const required = (name) => {
    const value = env[name]?.trim();
    if (!value) problems.push(`${name} is missing`);
    return value ?? '';
  };

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT must be a port number');

  // BASE_URL is the public address used in email links and the Origin check. On a Vercel Preview
  // it may be left unset: that deployment's own address is used (Production must set it).
  const previewUrl = env.VERCEL_ENV === 'preview' && env.VERCEL_URL ? `https://${env.VERCEL_URL.trim()}` : '';
  const baseUrl = env.BASE_URL?.trim() || previewUrl || required('BASE_URL');
  if (baseUrl && !isHttpUrl(baseUrl)) problems.push('BASE_URL must be an http(s) URL');

  const tokenSecret = required('TOKEN_SECRET');
  if (tokenSecret && tokenSecret.length < 32) problems.push('TOKEN_SECRET must be at least 32 characters');

  // Signs the admin area's access tokens; separate from TOKEN_SECRET (email confirmation links).
  const jwtSecret = required('JWT_SECRET');
  if (jwtSecret && jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');

  if (jwtSecret && jwtSecret === tokenSecret) problems.push('JWT_SECRET must be different from TOKEN_SECRET');

  // How many reverse proxies sit in front of the server (0 = none); needed for the real client IP in the rate limits.
  const trustProxyRaw = env.TRUST_PROXY?.trim() || (env.VERCEL ? '1' : '0'); // one proxy hop on Vercel
  if (!/^\d$/.test(trustProxyRaw)) problems.push('TRUST_PROXY must be a number of proxy hops from 0 to 9');
  const trustProxy = Number(trustProxyRaw);

  const apiKey = required('BREVO_API_KEY');
  const listIdRaw = required('BREVO_LIST_ID');
  const listId = Number(listIdRaw);
  if (listIdRaw && (!Number.isInteger(listId) || listId < 1)) problems.push('BREVO_LIST_ID must be a positive whole number');
  const senderEmail = required('BREVO_SENDER_EMAIL');
  const senderName = required('BREVO_SENDER_NAME');

  // Runtime uses the pooled URL when there is one; migrations use DIRECT_URL (see prisma.config.ts).
  const databaseUrlDirect = required('DATABASE_URL');
  const databaseUrl = env.DATABASE_URL_POOLED?.trim() || databaseUrlDirect;

  if (problems.length) {
    throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}`);
  }

  return {
    port,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    tokenSecret,
    jwtSecret,
    trustProxy,
    // Vercel Blob token: set on Vercel (uploads go to Blob); empty locally (uploads go to public/).
    blobToken: env.BLOB_READ_WRITE_TOKEN?.trim() || '',
    databaseUrl,
    brevo: { apiKey, listId, senderEmail, senderName },
  };
}
