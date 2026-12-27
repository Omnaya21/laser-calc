const express = require('express');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const MachineController = require('../controllers/machineController');

const router = express.Router();
router.use(requireApiAuth);

router.get('/', MachineController.list);
router.post('/', requireAdmin, MachineController.create);
router.put('/:id', requireAdmin, MachineController.update);
router.delete('/:id', requireAdmin, MachineController.remove);

module.exports = router;
