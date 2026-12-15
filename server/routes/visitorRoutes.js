/* =========================================================
   VISITOR CHECKS (public)
   GET  /api/visitor/gate      web server asks before serving a page
                               (the IP guard runs first and blocks)
   POST /api/visitor/location  the website sends the visitor's location;
                               it is written to Admin > Audit Logs
========================================================= */
const express = require("express");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const router = express.Router();

const { audit, clientIp } = require("../services/securityGuard");
const { getSecurityRules } = require("../services/securityRules");

router.get("/gate", (req, res) => res.status(204).end());

router.get("/rules", async (req, res) => {
    const rules = await getSecurityRules();
    res.json({ success: true, requireLocation: rules.requireLocation });
});

const locationLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many requests." }
});

/* the same visitor (IP + rounded spot) is logged at most every 6 hours */
const recent = new Map();
const REPEAT_MS = 6 * 60 * 60 * 1000;

router.post("/location", locationLimiter, async (req, res) => {
    const latitude = Number(req.body?.latitude);
    const longitude = Number(req.body?.longitude);
    const accuracy = Number(req.body?.accuracy);
    if (
        !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180
    ) {
        return res.status(400).json({ success: false, message: "Invalid location." });
    }

    let user = null;
    const header = req.headers.authorization || "";
    if (header.startsWith("Bearer ")) {
        try {
            const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
            const { User } = require("../models");
            user = await User.findByPk(decoded.id || decoded.userId, { attributes: ["id", "name", "email"] });
        } catch {
            user = null;
        }
    }

    const ip = clientIp(req);
    const key = `${ip}|${user?.id || 0}|${latitude.toFixed(2)},${longitude.toFixed(2)}`;
    const last = recent.get(key);
    if (!last || Date.now() - last > REPEAT_MS) {
        recent.set(key, Date.now());
        if (recent.size > 20000) recent.delete(recent.keys().next().value);

        const lat = latitude.toFixed(6);
        const lng = longitude.toFixed(6);
        const who = user ? `${user.name} (${user.email})` : "Visitor (not signed in)";
        const page = String(req.body?.page || "").slice(0, 200);
        const agent = String(req.headers["user-agent"] || "").slice(0, 300);
        await audit({
            req,
            adminId: null,
            action: "LOCATION_SHARED",
            entity: "Visitor",
            entityId: user?.id || null,
            description:
                `${who} shared location ${lat}, ${lng}` +
                (Number.isFinite(accuracy) ? ` (accuracy about ${Math.round(accuracy)} m)` : "") +
                ` from IP ${ip || "unknown"}. Map: https://www.google.com/maps?q=${lat},${lng}` +
                (page ? `. Page: ${page}` : "") +
                (agent ? `. Device: ${agent}` : "")
        });
    }

    return res.json({ success: true });
});

module.exports = router;
