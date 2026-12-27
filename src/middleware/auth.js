const UserModel = require('../models/userModel');

async function requireApiAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  try {
    const user = await UserModel.findById(req.session.userId);
    if (!user) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: 'Account no longer exists.' });
    }
    req.user = user;
    req.workshopId = user.workshop_id;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin permission required for this action.' });
  }
  return next();
}

async function requirePageAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.redirect('/login');
  }
  try {
    const user = await UserModel.findById(req.session.userId);
    if (!user) {
      req.session.destroy(() => {});
      return res.redirect('/login');
    }
    req.user = user;
    req.workshopId = user.workshop_id;
    res.locals.currentUser = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  requireApiAuth,
  requireAdmin,
  requirePageAuth,
};
