function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({
        message: 'Silakan login terlebih dahulu',
      });
    }

    const userRole = req.session.user.role;
    if (!allowedRoles.includes(userRole)) {
      return res.status(403).json({
        message: 'Akses ditolak untuk role ini',
      });
    }

    next();
  };
}

module.exports = { requireRole };