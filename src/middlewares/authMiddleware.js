function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({
      message: 'Silakan login terlebih dahulu',
    });
  }
  next();
}

module.exports = { requireAuth };