const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const pool = require('../db/pool');
const { seedWorkshopDefaults } = require('../db/defaults');
const WorkshopModel = require('../models/workshopModel');
const UserModel = require('../models/userModel');
const PasswordResetModel = require('../models/passwordResetModel');
const SettingsModel = require('../models/settingsModel');
const { getSafeBaseUrl } = require('../lib/url');
const { loginAttemptLimiter } = require('../lib/loginAttemptLimiter');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

const AuthController = {
  async me(req, res, next) {
    try {
      if (!req.session || !req.session.userId) {
        return res.status(401).json({ error: 'Not authenticated.' });
      }
      const user = await UserModel.findById(req.session.userId);
      if (!user) {
        req.session.destroy(() => {});
        return res.status(401).json({ error: 'Account no longer exists.' });
      }
      return res.json({ user });
    } catch (err) {
      return next(err);
    }
  },

  async register(req, res, next) {
    const name = String(req.body.name || '').trim();
    const workshopName = String(req.body.workshop_name || '').trim() || 'My Laser Workshop';
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (name.length < 2) {
      return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const existing = await UserModel.findByEmail(email, client);
      if (existing) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      const workshop = await WorkshopModel.create(workshopName, client);
      const passwordHash = await bcrypt.hash(password, 12);
      const user = await UserModel.create(
        { workshopId: workshop.id, name, email, passwordHash, role: 'admin' },
        client
      );

      await seedWorkshopDefaults(client, workshop.id, user.id);
      if (workshopName !== 'My Laser Workshop') {
        const current = await SettingsModel.getOrCreate(workshop.id, client);
        await SettingsModel.upsert(
          workshop.id,
          { ...current, business_name: workshopName.slice(0, 160) },
          client
        );
      }

      await client.query('COMMIT');

      return req.session.regenerate((regenErr) => {
        if (regenErr) return next(regenErr);
        req.session.userId = user.id;
        return req.session.save((saveErr) => {
          if (saveErr) return next(saveErr);
          return res.status(201).json({ user });
        });
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      if (err.code === '23505') {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      return next(err);
    } finally {
      client.release();
    }
  },

  async login(req, res, next) {
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      const password = String(req.body.password || '');

      if (!EMAIL_RE.test(email) || !password) {
        return res.status(400).json({ error: 'Please enter both email and password.' });
      }

      const attemptState = loginAttemptLimiter.check(email);
      if (attemptState.locked) {
        const minutes = Math.max(1, Math.ceil(attemptState.retryAfterSeconds / 60));
        res.setHeader('Retry-After', String(attemptState.retryAfterSeconds));
        return res.status(429).json({
          error: `Too many failed login attempts. Account temporarily locked. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        });
      }

      const userRow = await UserModel.findByEmailWithPassword(email);
      if (!userRow) {
        const updated = loginAttemptLimiter.recordFailure(email);
        if (updated.locked) {
          const minutes = Math.max(1, Math.ceil(updated.retryAfterSeconds / 60));
          res.setHeader('Retry-After', String(updated.retryAfterSeconds));
          return res.status(429).json({
            error: `Too many failed login attempts. Account temporarily locked. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
          });
        }
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const valid = await bcrypt.compare(password, userRow.password_hash);
      if (!valid) {
        const updated = loginAttemptLimiter.recordFailure(email);
        if (updated.locked) {
          const minutes = Math.max(1, Math.ceil(updated.retryAfterSeconds / 60));
          res.setHeader('Retry-After', String(updated.retryAfterSeconds));
          return res.status(429).json({
            error: `Too many failed login attempts. Account temporarily locked. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
          });
        }
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      loginAttemptLimiter.recordSuccess(email);

      return req.session.regenerate((regenErr) => {
        if (regenErr) return next(regenErr);
        req.session.userId = userRow.id;
        return req.session.save((saveErr) => {
          if (saveErr) return next(saveErr);
          return res.json({ user: UserModel.sanitize(userRow) });
        });
      });
    } catch (err) {
      return next(err);
    }
  },

  logout(req, res, next) {
    const cookieOpts = {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    };
    if (!req.session) {
      res.clearCookie('laser_calc.sid', cookieOpts);
      return res.json({ ok: true });
    }
    return req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie('laser_calc.sid', cookieOpts);
      return res.json({ ok: true });
    });
  },

  async forgotPassword(req, res, next) {
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      if (!EMAIL_RE.test(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }

      const user = await UserModel.findByEmail(email);
      let devResetUrl = null;

      if (user) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashToken(rawToken);
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
        await PasswordResetModel.create({ userId: user.id, tokenHash, expiresAt });

        const baseUrl = getSafeBaseUrl(req);
        const resetLink = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
        if (process.env.NODE_ENV === 'development') {
          devResetUrl = resetLink;
          console.log(`[DEV Password Reset] ${user.email}: ${resetLink}`);
        }
      }

      return res.json({
        message: 'If an account matches that email, a password reset link has been generated.',
        ...(devResetUrl ? { dev_reset_url: devResetUrl } : {}),
      });
    } catch (err) {
      return next(err);
    }
  },

  async resetPassword(req, res, next) {
    const token = String(req.body.token || '').trim();
    const password = String(req.body.password || '');

    if (!token) return res.status(400).json({ error: 'Reset token is required.' });
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const tokenRow = await PasswordResetModel.findByHash(hashToken(token), client);
      if (!tokenRow) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Invalid or expired reset token.' });
      }
      if (tokenRow.used_at || new Date(tokenRow.expires_at).getTime() < Date.now()) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'This reset token has expired or already been used.' });
      }

      const passwordHash = await bcrypt.hash(password, 12);
      await UserModel.updatePassword(tokenRow.user_id, passwordHash, client);
      await PasswordResetModel.markUsed(tokenRow.id, client);

      await client.query('COMMIT');
      return res.json({ ok: true, message: 'Password updated successfully. You can now sign in.' });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      return next(err);
    } finally {
      client.release();
    }
  },
};

module.exports = AuthController;
