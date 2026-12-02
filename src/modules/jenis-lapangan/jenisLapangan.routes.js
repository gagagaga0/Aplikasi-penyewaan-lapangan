const express = require('express');
const controller = require('./jenisLapangan.controller');
const { requireRole } = require('../../middlewares/roleMiddleware');

const router = express.Router();

router.get('/', controller.getAll);
router.post('/', requireRole('admin'), controller.create);
router.put('/:id', requireRole('admin'), controller.update);
router.delete('/:id', requireRole('admin'), controller.remove);

module.exports = router;