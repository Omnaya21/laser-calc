const QuoteModel = require('../models/quoteModel');
const SettingsModel = require('../models/settingsModel');
const AttachmentModel = require('../models/attachmentModel');
const { formatMoney } = require('../lib/calculator');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatDate(iso) {
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch (_err) {
    return String(iso || '');
  }
}

const PageController = {
  async renderApp(req, res, next) {
    try {
      const settings = await SettingsModel.getOrCreate(req.workshopId);
      return res.render('pages/index', {
        title: 'Laser Job Calculator & Workshop Suite',
        user: req.user,
        settings,
      });
    } catch (err) {
      return next(err);
    }
  },

  renderLogin(req, res) {
    if (req.session && req.session.userId) {
      return res.redirect('/');
    }
    return res.render('pages/login', {
      title: 'Sign In · Laser Job Calculator',
    });
  },

  renderResetPassword(req, res) {
    return res.render('pages/reset-password', {
      title: 'Reset Password · Laser Job Calculator',
      token: String(req.query.token || ''),
    });
  },

  async renderPrintQuote(req, res, next) {
    try {
      const id = String(req.query.id || '');
      if (!UUID_RE.test(id)) {
        return res.status(400).render('pages/error', {
          title: 'Invalid Quote · Laser Job Calculator',
          code: 400,
          message: 'Missing or invalid quote ID.',
          backHref: '/#history',
          backLabel: 'Return to History',
        });
      }

      const [quote, business] = await Promise.all([
        QuoteModel.findById(id, req.workshopId),
        SettingsModel.findBusinessIdentity(req.workshopId),
      ]);

      if (!quote) {
        return res.status(404).render('pages/error', {
          title: 'Quote Not Found · Laser Job Calculator',
          code: 404,
          message: 'Quote not found.',
          backHref: '/#history',
          backLabel: 'Return to History',
        });
      }

      const folio = String(quote.id).slice(0, 8).toUpperCase();
      return res.render('pages/print', {
        title: `Quote #${folio} v${quote.revision_number} · ${quote.project_name}`,
        quote,
        business,
        folio,
        formattedDate: formatDate(quote.created_at),
        formatMoney,
      });
    } catch (err) {
      return next(err);
    }
  },

  async renderJobTicket(req, res, next) {
    try {
      const id = String(req.query.id || '');
      if (!UUID_RE.test(id)) {
        return res.status(400).render('pages/error', {
          title: 'Invalid Ticket · Laser Job Calculator',
          code: 400,
          message: 'Missing or invalid job ticket ID.',
          backHref: '/#history',
          backLabel: 'Return to History',
        });
      }

      const [ticket, business, attachments] = await Promise.all([
        QuoteModel.findTicketById(id, req.workshopId),
        SettingsModel.findBusinessIdentity(req.workshopId),
        AttachmentModel.listByQuote(id),
      ]);

      if (!ticket) {
        return res.status(404).render('pages/error', {
          title: 'Ticket Not Found · Laser Job Calculator',
          code: 404,
          message: 'Production job ticket not found.',
          backHref: '/#history',
          backLabel: 'Return to History',
        });
      }

      const folio = String(ticket.id).slice(0, 8).toUpperCase();
      return res.render('pages/ticket', {
        title: `Job Ticket #${folio} · ${ticket.project_name}`,
        ticket,
        business,
        attachments,
        folio,
      });
    } catch (err) {
      return next(err);
    }
  },

  async renderSharedQuote(req, res, next) {
    try {
      const token = String(req.query.token || '').trim();
      if (!token || token.length < 16) {
        return res.status(400).render('pages/error', {
          title: 'Invalid Share Link · Laser Job Calculator',
          code: 400,
          message: 'Missing or invalid quote share token.',
          backHref: '/login',
          backLabel: 'Go to Sign In',
        });
      }

      const quote = await QuoteModel.findPublicByToken(token);
      if (!quote) {
        return res.status(404).render('pages/error', {
          title: 'Quote Unavailable · Laser Job Calculator',
          code: 404,
          message: 'Shared quote link not found.',
          backHref: '/login',
          backLabel: 'Go to Sign In',
        });
      }

      if (quote.share_expires_at && new Date(quote.share_expires_at).getTime() < Date.now()) {
        return res.status(410).render('pages/error', {
          title: 'Link Expired · Laser Job Calculator',
          code: 410,
          message: 'This quote link has expired. Please request a new link from the workshop.',
          backHref: '/login',
          backLabel: 'Go to Sign In',
        });
      }

      const business = await SettingsModel.findBusinessIdentity(quote.workshop_id);
      delete quote.workshop_id;
      const folio = String(quote.id).slice(0, 8).toUpperCase();

      return res.render('pages/share', {
        title: `Quote #${folio} · ${quote.project_name}`,
        quote,
        business,
        folio,
        token,
        alreadyApproved: quote.status === 'approved' || Boolean(quote.approved_by_client_at),
        formatMoney,
      });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = PageController;
