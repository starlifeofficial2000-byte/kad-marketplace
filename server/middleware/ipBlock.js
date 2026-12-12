/* =========================================================
   BLOCKED IP CHECK
   Runs before every API route. A request from an address on
   Admin > Blocked IPs gets 403 and nothing else.
========================================================= */

const { clientIp, isBlocked, recordHit } = require("../services/ipBlocklist");

module.exports = function ipBlock(req, res, next) {
    const ip = clientIp(req);
    if (!ip || !isBlocked(ip)) return next();

    recordHit(ip);
    return res.status(403).json({
        success: false,
        code: "IP_BLOCKED",
        message: "Access from your network has been blocked. Please contact support if you think this is a mistake."
    });
};
