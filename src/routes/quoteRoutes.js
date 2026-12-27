const express = require('express');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const QuoteController = require('../controllers/quoteController');

const router = express.Router();
router.use(requireApiAuth);

router.get('/export/csv', QuoteController.exportCsv);
router.get('/', QuoteController.list);
router.get('/:id', QuoteController.getById);
router.get('/:id/ticket', QuoteController.getTicket);
router.get('/:id/pdf', QuoteController.downloadPdf);
router.post('/', QuoteController.create);
router.patch('/:id/status', QuoteController.updateStatus);
router.post('/:id/share', QuoteController.createShareLink);
router.post('/:id/attachments', QuoteController.addAttachment);
router.delete('/:quoteId/attachments/:attId', QuoteController.removeAttachment);
router.delete('/:id', requireAdmin, QuoteController.remove);

module.exports = router;
