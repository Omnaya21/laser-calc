const express = require('express');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const ClientController = require('../controllers/clientController');

const router = express.Router();
router.use(requireApiAuth);

router.get('/', ClientController.list);
router.post('/', ClientController.create);
router.put('/:id', ClientController.update);
router.delete('/:id', requireAdmin, ClientController.remove);

module.exports = router;
