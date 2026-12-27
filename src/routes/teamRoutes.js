const express = require('express');
const { requireApiAuth, requireAdmin } = require('../middleware/auth');
const TeamController = require('../controllers/teamController');

const router = express.Router();
router.use(requireApiAuth);

router.get('/members', TeamController.listMembers);
router.post('/members', requireAdmin, TeamController.createMember);
router.patch('/members/:id', requireAdmin, TeamController.updateRole);
router.delete('/members/:id', requireAdmin, TeamController.removeMember);

module.exports = router;
