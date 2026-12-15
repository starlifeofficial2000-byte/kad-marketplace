/* =========================================================
   ADMIN ACCESS CODES, ROLE CHANGE CODES, SECURITY RULES
   /api/admin-access/*
========================================================= */
const express = require("express");
const router = express.Router();

const auth = require("../middleware/auth");
const adminAccess = require("../services/adminAccess");
const { ownerOnly } = require("../services/superAdmin");
const { getSecurityRules, saveSecurityRules } = require("../services/securityRules");
const ipReputation = require("../services/ipReputation");
const { audit } = require("../services/securityGuard");

const wrap = (handler) => async (req, res, next) => {
    try {
        await handler(req, res, next);
    } catch (error) {
        console.error("ADMIN ACCESS ERROR:", error);
        if (!res.headersSent) res.status(500).json({ success: false, message: "Something went wrong." });
    }
};

/* open to signed-in staff (no admin pass yet) */
router.get("/status", auth, wrap(adminAccess.status));
router.post("/verify", auth, wrap(adminAccess.verifyCode));

/* staff with an admin pass: ask the super admin for a role change code */
router.post(
    "/role-otp",
    auth,
    (req, res, next) => (adminAccess.isStaff(req.user)
        ? next()
        : res.status(403).json({ success: false, message: "Administrator access required." })),
    wrap(adminAccess.sendRoleOtp)
);

/* main super admin only */
router.get("/staff", auth, ownerOnly, wrap(adminAccess.listStaff));
router.put("/staff/:id/code", auth, ownerOnly, wrap(adminAccess.setCode));
router.delete("/staff/:id/code", auth, ownerOnly, wrap(adminAccess.removeCode));

router.get("/rules", auth, ownerOnly, wrap(async (req, res) => {
    res.json({ success: true, rules: await getSecurityRules(), ipReputation: ipReputation.status() });
}));

router.put("/rules", auth, ownerOnly, wrap(async (req, res) => {
    const before = await getSecurityRules();
    const rules = await saveSecurityRules(req.body || {});
    const changed = Object.keys(rules).filter((key) => rules[key] !== before[key]);
    if (changed.length) {
        await audit({
            req,
            adminId: req.user.id,
            action: "SECURITY_RULES_UPDATED",
            entity: "Setting",
            description: `Security rules changed: ${changed.map((key) => `${key} = ${rules[key]}`).join(", ")}`
        });
    }
    res.json({ success: true, rules });
}));

module.exports = router;
