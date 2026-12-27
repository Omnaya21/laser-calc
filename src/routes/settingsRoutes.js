const express = require('express');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const SettingsController = require('../controllers/settingsController');

const router = express.Router();
router.use(requireApiAuth);

router.get('/', SettingsController.get);
router.put('/', requireAdmin, SettingsController.update);

module.exports = router;
