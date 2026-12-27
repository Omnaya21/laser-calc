const express = require('express');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const MaterialController = require('../controllers/materialController');

const router = express.Router();
router.use(requireApiAuth);

router.get('/', MaterialController.list);
router.post('/', requireAdmin, MaterialController.create);
router.put('/:id', requireAdmin, MaterialController.update);
router.patch('/:id/stock', MaterialController.adjustStock);
router.delete('/:id', requireAdmin, MaterialController.remove);

module.exports = router;
