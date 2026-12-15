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

/* trusted addresses: never blocked (main super admin only) */
const trustedIps = require("../services/trustedIps");
const { clientIp } = require("../services/securityGuard");

router.get("/trusted-ips", auth, ownerOnly, wrap(async (req, res) => {
    await trustedIps.refresh();
    res.json({ success: true, trusted: trustedIps.all(), yourIp: clientIp(req) || "" });
}));

router.post("/trusted-ips", auth, ownerOnly, wrap(async (req, res) => {
    const ip = String(req.body?.ip || clientIp(req) || "").trim();
    let address;
    try {
        address = await trustedIps.add(ip, req.body?.label || "");
    } catch (error) {
        return res.status(400).json({ success: false, message: error.message });
    }
    await audit({
        req,
        adminId: req.user.id,
        action: "TRUSTED_IP_ADDED",
        entity: "Setting",
        description: `Trusted address added: ${address}${req.body?.label ? ` (${String(req.body.label).slice(0, 80)})` : ""}`
    });
    res.json({ success: true, ip: address, trusted: trustedIps.all() });
}));

router.delete("/trusted-ips/:ip", auth, ownerOnly, wrap(async (req, res) => {
    const removed = await trustedIps.remove(req.params.ip);
    if (removed) {
        await audit({
            req,
            adminId: req.user.id,
            action: "TRUSTED_IP_REMOVED",
            entity: "Setting",
            description: `Trusted address removed: ${req.params.ip}`
        });
    }
    res.json({ success: true, trusted: trustedIps.all() });
}));

/* =========================================================
   AUTHENTICATOR APP (any staff member, for their own account)
========================================================= */
const totp = require("../services/totp");
const QRCode = require("qrcode");
const staffOnly = (req, res, next) => (adminAccess.isStaff(req.user)
    ? next()
    : res.status(403).json({ success: false, message: "Administrator access required." }));

const loadSelf = async (req) => {
    const { User } = require("../models");
    return User.findByPk(req.user.id, { attributes: ["id", "name", "email", "totpSecret", "totpEnabled", "totpLastStep"] });
};

router.get("/authenticator", auth, staffOnly, wrap(async (req, res) => {
    const user = await loadSelf(req);
    res.json({ success: true, enabled: Boolean(user.totpEnabled && totp.decrypt(user.totpSecret)) });
}));

/* step 1: a new secret (not active until a code from it is confirmed) */
router.post("/authenticator/start", auth, staffOnly, wrap(async (req, res) => {
    const user = await loadSelf(req);
    if (user.totpEnabled && totp.decrypt(user.totpSecret)) {
        return res.status(400).json({ success: false, message: "The authenticator app is already on. Turn it off first to move it to a new phone." });
    }
    const secret = totp.newSecret();
    user.totpSecret = totp.encrypt(secret);
    user.totpEnabled = false;
    user.totpLastStep = 0;
    await user.save();
    const url = totp.otpauthUrl(secret, user.email);
    res.json({
        success: true,
        secret: secret.replace(/(.{4})/g, "$1 ").trim(),
        qr: await QRCode.toDataURL(url, { margin: 1, width: 240 }),
        url
    });
}));

/* step 2: prove the phone has it */
router.post("/authenticator/confirm", auth, staffOnly, wrap(async (req, res) => {
    const user = await loadSelf(req);
    const secret = totp.decrypt(user.totpSecret);
    if (!secret) return res.status(400).json({ success: false, message: "Start again: press Set up authenticator app." });
    if (user.totpEnabled) return res.json({ success: true, enabled: true });
    const step = totp.check(secret, req.body?.code, user.totpLastStep);
    if (!step) {
        return res.status(400).json({ success: false, message: "That code is not right. Check the phone's time is automatic and try the newest code." });
    }
    user.totpEnabled = true;
    user.totpLastStep = step;
    await user.save();
    await audit({
        req,
        adminId: user.id,
        action: "AUTHENTICATOR_ON",
        entity: "User",
        entityId: user.id,
        description: `${user.name} (${user.email}) turned on authenticator app sign-in.`
    });
    res.json({ success: true, enabled: true, message: "Authenticator app is on. From now on, sign in with its 6-digit code instead of an emailed code." });
}));

/* turn off: needs a current code from the app */
router.post("/authenticator/disable", auth, staffOnly, wrap(async (req, res) => {
    const user = await loadSelf(req);
    const secret = totp.decrypt(user.totpSecret);
    if (user.totpEnabled && secret) {
        const step = totp.check(secret, req.body?.code, user.totpLastStep);
        if (!step) return res.status(400).json({ success: false, message: "Enter the current code from your authenticator app to turn it off." });
    }
    user.totpSecret = null;
    user.totpEnabled = false;
    user.totpLastStep = 0;
    await user.save();
    await audit({
        req,
        adminId: user.id,
        action: "AUTHENTICATOR_OFF",
        entity: "User",
        entityId: user.id,
        description: `${user.name} (${user.email}) turned off authenticator app sign-in.`
    });
    res.json({ success: true, enabled: false, message: "Authenticator app is off. Sign-in codes come by email again." });
}));

/* main super admin: reset a staff member who lost their phone */
router.delete("/staff/:id/authenticator", auth, ownerOnly, wrap(async (req, res) => {
    const { User } = require("../models");
    const user = await User.findByPk(req.params.id, { attributes: ["id", "name", "email", "totpSecret", "totpEnabled", "totpLastStep"] });
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    user.totpSecret = null;
    user.totpEnabled = false;
    user.totpLastStep = 0;
    await user.save();
    await audit({
        req,
        adminId: req.user.id,
        action: "AUTHENTICATOR_RESET",
        entity: "User",
        entityId: user.id,
        description: `Authenticator app reset for ${user.name} (${user.email}); sign-in codes go by email again.`
    });
    res.json({ success: true, message: `${user.name} now gets sign-in codes by email again.` });
}));

module.exports = router;
