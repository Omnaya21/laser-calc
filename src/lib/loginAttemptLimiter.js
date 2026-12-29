const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const DEFAULT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function createLoginAttemptLimiter({
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  lockoutMs = DEFAULT_LOCKOUT_MS,
  windowMs = DEFAULT_WINDOW_MS,
} = {}) {
  const attempts = new Map();

  function normalizeKey(key) {
    return String(key || '').trim().toLowerCase();
  }

  function prune(now = Date.now()) {
    for (const [key, entry] of attempts.entries()) {
      const lockExpired = !entry.lockedUntil || entry.lockedUntil <= now;
      const windowExpired = now - entry.firstAttemptAt > windowMs;
      if (lockExpired && windowExpired) {
        attempts.delete(key);
      }
    }
  }

  function check(rawKey, now = Date.now()) {
    const key = normalizeKey(rawKey);
    if (!key) return { locked: false, retryAfterSeconds: 0, remainingAttempts: maxAttempts };

    const entry = attempts.get(key);
    if (!entry) {
      return { locked: false, retryAfterSeconds: 0, remainingAttempts: maxAttempts };
    }

    if (entry.lockedUntil && entry.lockedUntil > now) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)),
        remainingAttempts: 0,
      };
    }

    // Lock or window expired — reset counter
    if (entry.lockedUntil || now - entry.firstAttemptAt > windowMs) {
      attempts.delete(key);
      return { locked: false, retryAfterSeconds: 0, remainingAttempts: maxAttempts };
    }

    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, maxAttempts - entry.count),
    };
  }

  function recordFailure(rawKey, now = Date.now()) {
    const key = normalizeKey(rawKey);
    if (!key) return { locked: false, retryAfterSeconds: 0, remainingAttempts: maxAttempts };

    if (attempts.size > 1000) prune(now);

    const existing = attempts.get(key);
    let entry;
    if (!existing || now - existing.firstAttemptAt > windowMs || (existing.lockedUntil && existing.lockedUntil <= now)) {
      entry = { count: 1, firstAttemptAt: now, lockedUntil: null };
    } else {
      entry = existing;
      entry.count += 1;
    }

    if (entry.count >= maxAttempts) {
      entry.lockedUntil = now + lockoutMs;
      attempts.set(key, entry);
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil(lockoutMs / 1000)),
        remainingAttempts: 0,
      };
    }

    attempts.set(key, entry);
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: Math.max(0, maxAttempts - entry.count),
    };
  }

  function recordSuccess(rawKey) {
    const key = normalizeKey(rawKey);
    if (key) attempts.delete(key);
  }

  function reset() {
    attempts.clear();
  }

  return {
    check,
    recordFailure,
    recordSuccess,
    reset,
    maxAttempts,
    lockoutMs,
    windowMs,
  };
}

const loginAttemptLimiter = createLoginAttemptLimiter({
  maxAttempts: Math.max(1, Number(process.env.LOGIN_MAX_ATTEMPTS) || DEFAULT_MAX_ATTEMPTS),
  lockoutMs: Math.max(1000, (Number(process.env.LOGIN_LOCKOUT_MINUTES) || 15) * 60 * 1000),
});

module.exports = {
  createLoginAttemptLimiter,
  loginAttemptLimiter,
};
