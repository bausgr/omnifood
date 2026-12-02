// In-memory limits on welcome emails. Per process only: they move to Redis when deployed.

// Gmail ignores dots and anything after "+", and googlemail.com is the same mailbox,
// so all those spellings count as one inbox for the limits. Other domains: drop "+tag".
export function inboxKey(email) {
  const at = email.lastIndexOf('@');
  let local = email.slice(0, at).split('+')[0];
  let domain = email.slice(at + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replaceAll('.', '');
  return `${local}@${domain}`;
}

// Per inbox: at most one email per `windowMs`, and at most `maxSends` per `periodMs`.
export function createEmailThrottle({ windowMs, maxSends = Infinity, periodMs = windowMs }) {
  const sends = new Map(); // key -> timestamps, oldest first

  return {
    allow(key, now = Date.now()) {
      for (const [k, times] of sends) {
        const recent = times.filter((t) => now - t < periodMs);
        if (recent.length) sends.set(k, recent);
        else sends.delete(k);
      }
      const times = sends.get(key) ?? [];
      const last = times.at(-1);
      if (last !== undefined && now - last < windowMs) return false;
      if (times.length >= maxSends) return false;
      sends.set(key, [...times, now]);
      return true;
    },
    release(key) {
      const times = sends.get(key);
      if (!times) return;
      times.pop();
      if (!times.length) sends.delete(key);
    },
  };
}

// Across all visitors: at most `limit` emails per UTC day, so one sender can't use up
// the Brevo free quota (300/day).
export function createDailyCap({ limit }) {
  let day = '';
  let count = 0;

  return {
    allow(now = Date.now()) {
      const today = new Date(now).toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        count = 0;
      }
      if (count >= limit) return false;
      count += 1;
      return true;
    },
    release() {
      if (count > 0) count -= 1;
    },
  };
}
