/* =========================================================
   ADMIN PANEL ACCESS CODES + ROLE CHANGE CODES
   1. Every staff member needs a personal access code before
      any admin page or admin API works. The main super admin
      gives the codes on Admin > Access Codes. The super admin's
      own starting code is 2001 (change it on that page).
      A correct code gives a pass (X-Admin-Code header) that
      lasts 12 hours or until the code or password changes.
   2. Any role change (anyone's role, role permissions, roles,
      permissions) needs a one-time code that is emailed to the
      main super admin (X-Role-OTP header).
========================================================= */

const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const superAdmin = require("./superAdmin");
const { recordFailure, clearFailures, audit } = require("./securityGuard");

const DEFAULT_OWNER_CODE = "2001";
const PASS_HOURS = 12;
const ROLE_OTP_MINUTES = 10;

/* API areas that need the admin pass */
const PROTECTED = [
    /^\/api\/admin(\/|$)/,
    /^\/api\/admin-access(\/|$)/,
    /^\/api\/roles(\/|$)/,
    /^\/api\/permissions(\/|$)/,
    /^\/api\/backups(\/|$)/,
    /^\/api\/security(\/|$)/,
    /^\/api\/users\/admin(\/|$)/
];
const OPEN = new Set(["/api/admin-access/verify", "/api/admin-access/status"]);

const ADMIN_PERMISSIONS = new Set([
    "manage_users", "manage_roles", "manage_permissions", "assign_roles", "view_roles",
    "manage_products", "approve_products", "reject_products", "delete_products",
    "manage_stores", "manage_subscriptions", "manage_payments", "manage_promotions",
    "manage_reports", "manage_settings", "view_analytics", "view_security_alerts",
    "manage_security", "view_audit_logs", "view_login_history", "admin_access", "super_admin",
    "block_users", "delete_users", "manage_messages"
]);
const NON_STAFF_ROLES = new Set(["seller", "buyer", "user"]);

const isStaff = (reqUser) => {
    if (!reqUser) return false;
    const roles = (reqUser.roles || []).map((r) => String(r).toLowerCase());
    if (roles.some((r) => !NON_STAFF_ROLES.has(r))) return true;
    return (reqUser.permissions || []).some((p) => ADMIN_PERMISSIONS.has(p));
};

const codeFingerprint = (hash) =>
    crypto.createHash("sha256").update(String(hash || "")).digest("hex").slice(0, 16);

/* A signed admin pass, tied to the current code and sign-in version. */
const makePass = (user) =>
    jwt.sign(
        {
            id: user.id,
            purpose: "admin-code",
            ch: codeFingerprint(user.adminAccessCode),
            tv: Number(user.tokenVersion) || 0
        },
        process.env.JWT_SECRET,
        { expiresIn: `${PASS_HOURS}h` }
    );

/* On start: the main super admin gets code 2001 if they have none. */
async function ensureOwnerCode() {
    const { User } = require("../models");
    const ownerId = await superAdmin.getOwnerId({ fresh: true });
    if (!ownerId) return;
    const owner = await User.findByPk(ownerId, { attributes: ["id", "adminAccessCode"] });
    if (owner && !owner.adminAccessCode) {
        owner.adminAccessCode = await bcrypt.hash(DEFAULT_OWNER_CODE, 10);
        await owner.save();
        console.log("🔑 Super admin access code set to the starting code. Change it on Admin > Access Codes.");
    }
}

const bearerUserId = (req) => {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) return null;
    try {
        const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
        return { id: Number(decoded.id || decoded.userId), tv: Number(decoded.tv) || 0 };
    } catch {
        return null;
    }
};

/* Middleware (app level): admin areas need a valid admin pass. */
async function requireAdminCode(req, res, next) {
    const path = req.path;
    if (OPEN.has(path) || !PROTECTED.some((pattern) => pattern.test(path))) return next();
    if (req.method === "OPTIONS") return next();

    const session = bearerUserId(req);
    if (!session || !session.id) return next(); // the route itself answers 401

    const pass = req.headers["x-admin-code"];
    if (pass) {
        try {
            const decoded = jwt.verify(String(pass), process.env.JWT_SECRET);
            if (decoded.purpose === "admin-code" && Number(decoded.id) === session.id) {
                const { User } = require("../models");
                const user = await User.findByPk(session.id, { attributes: ["id", "adminAccessCode", "tokenVersion"] });
                if (
                    user &&
                    user.adminAccessCode &&
                    decoded.ch === codeFingerprint(user.adminAccessCode) &&
                    Number(decoded.tv) === (Number(user.tokenVersion) || 0)
                ) {
                    return next();
                }
            }
        } catch {
            /* expired or forged pass */
        }
    }

    return res.status(403).json({
        success: false,
        code: "ADMIN_CODE_REQUIRED",
        message: "Enter your admin access code to continue."
    });
}

/* POST /api/admin-access/verify  { code } */
async function verifyCode(req, res) {
    const { User } = require("../models");
    if (!isStaff(req.user)) {
        return res.status(403).json({ success: false, message: "Administrator access required." });
    }
    const code = String(req.body?.code || "").trim();
    const user = await User.findByPk(req.user.id, { attributes: ["id", "name", "email", "adminAccessCode", "tokenVersion"] });

    if (!user.adminAccessCode) {
        return res.status(403).json({
            success: false,
            code: "NO_ADMIN_CODE",
            message: "You have no admin access code yet. Ask the super admin to give you one."
        });
    }

    const ok = /^\d{4,8}$/.test(code) && (await bcrypt.compare(code, user.adminAccessCode));
    if (!ok) {
        const result = await recordFailure(req, "wrong admin access code");
        await audit({
            req,
            adminId: user.id,
            action: "ADMIN_CODE_FAILED",
            entity: "User",
            entityId: user.id,
            description: `${user.name} (${user.email}) entered a wrong admin access code.`
        });
        const { failureMessage } = require("./securityGuard");
        return res.status(result.blocked ? 403 : 400).json({
            success: false,
            code: result.blocked ? "IP_BLOCKED" : "WRONG_ADMIN_CODE",
            message: failureMessage("Wrong access code.", result)
        });
    }

    clearFailures(req);
    const pass = makePass(user);
    await audit({
        req,
        adminId: user.id,
        action: "ADMIN_CODE_VERIFIED",
        entity: "User",
        entityId: user.id,
        description: `${user.name} (${user.email}) opened the admin panel with their access code.`
    });
    return res.json({ success: true, adminCodeToken: pass, expiresInHours: PASS_HOURS });
}

/* GET /api/admin-access/status */
async function status(req, res) {
    const { User } = require("../models");
    const user = await User.findByPk(req.user.id, { attributes: ["id", "adminAccessCode"] });
    return res.json({
        success: true,
        isStaff: isStaff(req.user),
        isOwner: await superAdmin.isOwner(req.user.id),
        hasCode: Boolean(user?.adminAccessCode)
    });
}

/* GET /api/admin-access/staff (owner only) */
async function listStaff(req, res) {
    const { User, Role } = require("../models");
    const { Op } = require("sequelize");
    const ownerId = await superAdmin.getOwnerId();
    const users = await User.findAll({
        attributes: ["id", "name", "email", "role", "status", "adminAccessCode", "totpEnabled", "updatedAt"],
        include: [{ model: Role, as: "roles", through: { attributes: [] }, attributes: ["id", "name"], required: false }],
        where: {
            [Op.or]: [
                { role: "admin" },
                { adminAccessCode: { [Op.ne]: null } },
                { "$roles.name$": { [Op.notIn]: ["Seller", "Buyer", "User", "seller", "buyer", "user"] } }
            ]
        },
        order: [["id", "ASC"]],
        subQuery: false
    });
    const staff = users.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        status: user.status,
        roles: (user.roles || []).map((role) => role.name),
        isOwner: Number(user.id) === Number(ownerId),
        hasCode: Boolean(user.adminAccessCode),
        authenticator: Boolean(user.totpEnabled)
    }));
    return res.json({ success: true, staff });
}

const generateCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

/* PUT /api/admin-access/staff/:id/code { code?, generate? } (owner only) */
async function setCode(req, res) {
    const { User } = require("../models");
    const { Op } = require("sequelize");
    const user = await User.findByPk(req.params.id, { attributes: ["id", "name", "email", "adminAccessCode"] });
    if (!user) return res.status(404).json({ success: false, message: "User not found." });

    let code = req.body?.generate ? generateCode() : String(req.body?.code || "").trim();
    if (!/^\d{4,8}$/.test(code)) {
        return res.status(400).json({ success: false, message: "The code must be 4 to 8 digits." });
    }

    /* every code must be unique */
    const others = await User.findAll({
        attributes: ["id", "adminAccessCode"],
        where: { id: { [Op.ne]: user.id }, adminAccessCode: { [Op.ne]: null } }
    });
    for (let tries = 0; tries < 5; tries++) {
        let taken = false;
        for (const other of others) {
            if (await bcrypt.compare(code, other.adminAccessCode)) {
                taken = true;
                break;
            }
        }
        if (!taken) break;
        if (!req.body?.generate) {
            return res.status(409).json({ success: false, message: "Another staff member already has this code. Choose a different one." });
        }
        code = generateCode();
    }

    user.adminAccessCode = await bcrypt.hash(code, 10);
    await user.save();
    await audit({
        req,
        adminId: req.user.id,
        action: "ADMIN_CODE_ASSIGNED",
        entity: "User",
        entityId: user.id,
        description: `Admin access code set for ${user.name} (${user.email}).`
    });
    /* changing your own code would end your current admin pass, so hand back a new one */
    let adminCodeToken;
    if (Number(user.id) === Number(req.user.id)) {
        const fresh = await User.findByPk(user.id, { attributes: ["id", "adminAccessCode", "tokenVersion"] });
        adminCodeToken = makePass(fresh);
    }
    /* the code is shown once; only its hash is stored */
    return res.json({
        success: true,
        code,
        adminCodeToken,
        message: adminCodeToken
            ? "Your new access code is shown below. Write it down now; it will not be shown again."
            : `Access code set for ${user.name}. Give it to them privately; it will not be shown again.`
    });
}

/* DELETE /api/admin-access/staff/:id/code (owner only) */
async function removeCode(req, res) {
    const { User } = require("../models");
    if (await superAdmin.isOwner(req.params.id)) {
        return res.status(400).json({ success: false, message: "The super admin must always have a code. Set a new one instead." });
    }
    const user = await User.findByPk(req.params.id, { attributes: ["id", "name", "email", "adminAccessCode"] });
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    user.adminAccessCode = null;
    await user.save();
    await audit({
        req,
        adminId: req.user.id,
        action: "ADMIN_CODE_REMOVED",
        entity: "User",
        entityId: user.id,
        description: `Admin access code removed for ${user.name} (${user.email}). They can no longer open the admin panel.`
    });
    return res.json({ success: true, message: `${user.name} can no longer open the admin panel.` });
}

/* ---------------------------------------------------------
   ROLE CHANGE CODES (emailed to the main super admin)
--------------------------------------------------------- */
const roleCodes = new Map(); // actorId -> { hash, expires, attempts }

/* POST /api/admin-access/role-otp { action? } */
async function sendRoleOtp(req, res) {
    const { User } = require("../models");
    const ownerId = await superAdmin.getOwnerId();
    const owner = ownerId ? await User.findByPk(ownerId, { attributes: ["id", "email", "name"] }) : null;
    if (!owner?.email) {
        return res.status(500).json({ success: false, message: "No super admin email to send the code to." });
    }

    const existing = roleCodes.get(req.user.id);
    if (existing && existing.sentAt && Date.now() - existing.sentAt < 30000) {
        return res.status(429).json({ success: false, message: "Please wait 30 seconds before asking for another code." });
    }

    const code = generateCode();
    roleCodes.set(req.user.id, {
        hash: await bcrypt.hash(code, 10),
        expires: Date.now() + ROLE_OTP_MINUTES * 60000,
        attempts: 0,
        sentAt: Date.now()
    });

    const action = superAdmin.escapeHtml(String(req.body?.action || "change a role").slice(0, 200));
    const who = superAdmin.escapeHtml(`${req.user.name} (${req.user.email})`);
    try {
        const { sendEmail } = require("./emailService");
        await sendEmail(
            owner.email,
            "KAD Marketplace role change code",
            `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px">
                <h2 style="color:#0562be;margin-top:0">Role change request</h2>
                <p><strong>${who}</strong> wants to <strong>${action}</strong>.</p>
                <p>Give them this code only if you approve:</p>
                <div style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#0562be;background:#f1f5f9;padding:16px;text-align:center;border-radius:10px">${code}</div>
                <p>The code works for ${ROLE_OTP_MINUTES} minutes. If you did not expect this, do not share it and check Admin &gt; Audit Logs.</p>
            </div>`
        );
    } catch (error) {
        roleCodes.delete(req.user.id);
        console.error("ROLE OTP EMAIL ERROR:", error.message);
        return res.status(500).json({ success: false, message: "Could not send the code. Check the email settings." });
    }

    await audit({
        req,
        adminId: req.user.id,
        action: "ROLE_CHANGE_CODE_SENT",
        entity: "Role",
        description: `${req.user.name} (${req.user.email}) asked for a role change code to ${String(req.body?.action || "change a role").slice(0, 200)}.`
    });

    const masked = owner.email.replace(/^(.)(.*)(@.*)$/, (m, a, b, c) => `${a}${"*".repeat(Math.max(2, b.length))}${c}`);
    return res.json({ success: true, message: `A code was sent to the super admin (${masked}).` });
}

/* Middleware: role changes need the emailed code in X-Role-OTP */
async function requireRoleOtp(req, res, next) {
    const code = String(req.headers["x-role-otp"] || "").trim();
    if (!code) {
        return res.status(428).json({
            success: false,
            code: "ROLE_OTP_REQUIRED",
            message: "Role changes need a code from the super admin's email."
        });
    }
    const entry = roleCodes.get(req.user?.id);
    if (!entry || entry.expires < Date.now()) {
        roleCodes.delete(req.user?.id);
        return res.status(428).json({
            success: false,
            code: "ROLE_OTP_REQUIRED",
            message: "The code has expired. Ask for a new one."
        });
    }
    if (!/^\d{6}$/.test(code) || !(await bcrypt.compare(code, entry.hash))) {
        entry.attempts += 1;
        if (entry.attempts >= 5) roleCodes.delete(req.user.id);
        const result = await recordFailure(req, "wrong role change code");
        const { failureMessage } = require("./securityGuard");
        return res.status(result.blocked ? 403 : 428).json({
            success: false,
            code: result.blocked ? "IP_BLOCKED" : "ROLE_OTP_INVALID",
            message: failureMessage("Wrong role change code.", result)
        });
    }
    /* the code stays valid until it expires, so one save that sends several requests works */
    return next();
}

module.exports = {
    DEFAULT_OWNER_CODE,
    isStaff,
    ensureOwnerCode,
    requireAdminCode,
    verifyCode,
    status,
    listStaff,
    setCode,
    removeCode,
    sendRoleOtp,
    requireRoleOtp
};
