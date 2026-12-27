const express = require('express');
const { requireApiAuth } = require('../middleware/auth');
const AnalyticsController = require('../controllers/analyticsController');

const router = express.Router();
router.use(requireApiAuth);

router.get('/dashboard', AnalyticsController.dashboard);

module.exports = router;
