const express = require('express');
const rateLimit = require('express-rate-limit');
const PublicQuoteController = require('../controllers/publicQuoteController');

const router = express.Router();

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

router.use(publicLimiter);

router.get('/:token', PublicQuoteController.getByToken);
router.post('/:token/approve', PublicQuoteController.approve);

module.exports = router;
