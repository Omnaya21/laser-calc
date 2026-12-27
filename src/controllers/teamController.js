const bcrypt = require('bcryptjs');
const UserModel = require('../models/userModel');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const TeamController = {
  async listMembers(req, res, next) {
    try {
      const members = await UserModel.listByWorkshop(req.workshopId);
      return res.json({ members });
    } catch (err) {
      return next(err);
    }
  },

  async createMember(req, res, next) {
    try {
      const name = String(req.body.name || '').trim();
      const email = String(req.body.email || '').trim().toLowerCase();
      const password = String(req.body.password || '');
      const role = req.body.role === 'admin' ? 'admin' : 'operator';

      if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });
      if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Please enter a valid email.' });
      if (password.length < 8) return res.status(400).json({ error: 'Temporary password must be at least 8 characters.' });

      const exists = await UserModel.findByEmail(email);
      if (exists) return res.status(409).json({ error: 'A user with this email already exists.' });

      const passwordHash = await bcrypt.hash(password, 12);
      const member = await UserModel.create({
        workshopId: req.workshopId,
        name,
        email,
        passwordHash,
        role,
      });
      return res.status(201).json({ member });
    } catch (err) {
      return next(err);
    }
  },

  async updateRole(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      const role = req.body.role === 'admin' ? 'admin' : 'operator';
      if (req.params.id === req.user.id && role !== 'admin') {
        return res.status(400).json({ error: 'You cannot demote yourself from admin.' });
      }
      const member = await UserModel.updateRole(req.params.id, req.workshopId, role);
      if (!member) return res.status(404).json({ error: 'Team member not found.' });
      return res.json({ member });
    } catch (err) {
      return next(err);
    }
  },

  async removeMember(req, res, next) {
    try {
      if (!UUID_RE.test(req.params.id)) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      if (req.params.id === req.user.id) {
        return res.status(400).json({ error: 'You cannot remove your own account.' });
      }
      const removed = await UserModel.removeFromWorkshop(req.params.id, req.workshopId);
      if (!removed) return res.status(404).json({ error: 'Team member not found.' });
      return res.json({ ok: true, id: removed.id });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = TeamController;
