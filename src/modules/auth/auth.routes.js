const express = require('express');
const authController = require('./auth.controller');
const { requireAuth } = require('../../middlewares/authMiddleware');

const router = express.Router();

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/logout', requireAuth, authController.logout);
router.get('/me', authController.me);

module.exports = router;