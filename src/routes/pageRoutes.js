const express = require('express');
const { requirePageAuth } = require('../middleware/auth');
const PageController = require('../controllers/pageController');

const router = express.Router();

// Authenticated EJS pages
router.get('/', requirePageAuth, PageController.renderApp);
router.get('/index.html', (_req, res) => res.redirect('/'));
router.get('/print', requirePageAuth, PageController.renderPrintQuote);
router.get('/print.html', requirePageAuth, PageController.renderPrintQuote);
router.get('/ticket', requirePageAuth, PageController.renderJobTicket);
router.get('/ticket.html', requirePageAuth, PageController.renderJobTicket);

// Public EJS pages
router.get('/login', PageController.renderLogin);
router.get('/login.html', (_req, res) => res.redirect('/login'));
router.get('/reset-password', PageController.renderResetPassword);
router.get('/reset-password.html', PageController.renderResetPassword);
router.get('/share', PageController.renderSharedQuote);
router.get('/share.html', PageController.renderSharedQuote);

module.exports = router;
