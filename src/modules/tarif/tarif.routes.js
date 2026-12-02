const express = require('express');
const controller = require('./tarif.controller');
const { requireRole } = require('../../middlewares/roleMiddleware');

const router = express.Router();

router.get('/', controller.getAll);
router.post('/', requireRole('admin'), controller.upsert);
router.delete('/:id', requireRole('admin'), controller.remove);

module.exports = router;