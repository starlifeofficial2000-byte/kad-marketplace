/* =========================================================
   THE MAIN SUPER ADMIN ACCOUNT (the "owner")
   - Exactly one account holds the "Super Admin" role.
   - It is the account named in SUPER_ADMIN_EMAIL, or else the
     oldest account that holds the Super Admin role. Its id is
     saved in Settings ("super_admin_owner_id").
   - Anyone else who tries to delete it, block it, sign it out
     or change its role is signed out and their own account is
     deleted permanently. The attempt stays on Audit Logs.
========================================================= */

const SETTING_KEY = "super_admin_owner_id";
const SUPER_ROLE = "Super Admin";

let ownerCache = null; // { id, at }

const normalizeName = (name) => String(name || "").trim().toLowerCase().replace(/[\s_-]+/g, " ");
const isSuperRoleName = (name) => normalizeName(name) === "super admin";

async function getSuperRole() {
    const { Role } = require("../models");
    const roles = await Role.findAll();
    return roles.find((role) => isSuperRoleName(role.name)) || null;
}

async function resolveOwnerId() {
    const { User, Role, Setting } = require("../models");

    const pinnedEmail = String(process.env.SUPER_ADMIN_EMAIL || "").trim().toLowerCase();
    if (pinnedEmail) {
        const pinned = await User.findOne({ where: { email: pinnedEmail }, attributes: ["id"] });
        if (pinned) return pinned.id;
    }

    const saved = await Setting.findOne({ where: { settingKey: SETTING_KEY } });
    if (saved?.settingValue) {
        const id = Number(saved.settingValue);
        if (Number.isInteger(id) && id > 0 && (await User.findByPk(id, { attributes: ["id"] }))) {
            return id;
        }
    }

    const superRole = await getSuperRole();
    if (!superRole) return null;
    const holders = await User.findAll({
        attributes: ["id"],
        include: [{ model: Role, as: "roles", where: { id: superRole.id }, through: { attributes: [] } }],
        order: [["id", "ASC"]]
    });
    return holders.length ? holders[0].id : null;
}

async function getOwnerId({ fresh = false } = {}) {
    if (!fresh && ownerCache && Date.now() - ownerCache.at < 60000) return ownerCache.id;
    let id = null;
    try {
        id = await resolveOwnerId();
    } catch (error) {
        console.error("SUPER ADMIN OWNER LOOKUP ERROR:", error.message);
        return ownerCache ? ownerCache.id : null;
    }
    ownerCache = { id, at: Date.now() };
    return id;
}

const isOwner = async (userId) => {
    const ownerId = await getOwnerId();
    return Boolean(ownerId) && Number(userId) === Number(ownerId);
};

/*
 * On start: save the owner, make sure the owner holds the Super Admin
 * role and nobody else does (others are moved to "Admin").
 */
async function ensureUniqueSuperAdmin() {
    const { User, Role, UserRole, Setting } = require("../models");
    const { audit } = require("./securityGuard");

    const ownerId = await getOwnerId({ fresh: true });
    if (!ownerId) {
        console.warn("⚠️ No super admin account found. Give one account the Super Admin role.");
        return null;
    }

    const [setting] = await Setting.findOrCreate({
        where: { settingKey: SETTING_KEY },
        defaults: { settingKey: SETTING_KEY, settingValue: String(ownerId), category: "Security" }
    });
    if (String(setting.settingValue) !== String(ownerId)) {
        setting.settingValue = String(ownerId);
        await setting.save();
    }

    const superRole = await getSuperRole();
    if (superRole) {
        await UserRole.findOrCreate({
            where: { userId: ownerId, roleId: superRole.id },
            defaults: { userId: ownerId, roleId: superRole.id }
        });

        const others = (await UserRole.findAll({ where: { roleId: superRole.id } }))
            .filter((link) => Number(link.userId) !== Number(ownerId));

        /*
         * Other Super Admin holders are only moved to Admin when the
         * owner is named in SUPER_ADMIN_EMAIL, so the wrong account can
         * never be demoted by a guess.
         */
        if (others.length && !String(process.env.SUPER_ADMIN_EMAIL || "").trim()) {
            console.warn(
                `⚠️ ${others.length} other account(s) also hold Super Admin. ` +
                "Set SUPER_ADMIN_EMAIL to the main super admin's email to keep only that one."
            );
            others.length = 0;
        }

        const adminRole = await Role.findOne({ where: { name: "Admin" } });
        for (const link of others) {
            await link.destroy();
            if (adminRole) {
                await UserRole.findOrCreate({
                    where: { userId: link.userId, roleId: adminRole.id },
                    defaults: { userId: link.userId, roleId: adminRole.id }
                });
            }
            const user = await User.findByPk(link.userId, { attributes: ["id", "name", "email"] });
            await audit({
                action: "SUPER_ADMIN_ROLE_REMOVED",
                entity: "User",
                entityId: link.userId,
                description: `Only one super admin is allowed. ${user ? `${user.name} (${user.email})` : `User #${link.userId}`} was moved from Super Admin to Admin.`
            });
        }
    }

    const owner = await User.findByPk(ownerId, { attributes: ["id", "email"] });
    console.log(`👑 Main super admin: ${owner?.email} (#${ownerId})`);
    return ownerId;
}

async function notifyOwner(subject, html) {
    try {
        const { User } = require("../models");
        const ownerId = await getOwnerId();
        const owner = ownerId ? await User.findByPk(ownerId, { attributes: ["email", "name"] }) : null;
        if (!owner?.email) return;
        const { sendEmail } = require("./emailService");
        await sendEmail(owner.email, subject, html);
    } catch (error) {
        console.error("SUPER ADMIN NOTICE EMAIL ERROR:", error.message);
    }
}

const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/*
 * Signs the actor out everywhere and deletes their account for good.
 * Sends the response.
 */
async function punish(req, res, attempted) {
    const { User, UserRole } = require("../models");
    const { audit, alert, clientIp } = require("./securityGuard");
    const actorId = Number(req.user?.id);
    const actor = await User.findByPk(actorId, { attributes: ["id", "name", "email", "tokenVersion"] });
    const who = actor ? `${actor.name} (${actor.email}, #${actor.id})` : `User #${actorId}`;
    const ip = clientIp(req);

    if (actor) {
        /* 1. sign out everywhere */
        try {
            await User.update(
                { tokenVersion: (Number(actor.tokenVersion) || 0) + 1, status: "blocked" },
                { where: { id: actor.id } }
            );
            await UserRole.destroy({ where: { userId: actor.id } });
        } catch (error) {
            console.error("PUNISH SIGN-OUT ERROR:", error.message);
        }

        /* 2. delete the account permanently (audit rows are kept) */
        try {
            const { deleteUserCompletely } = require("../controllers/accountController");
            await deleteUserCompletely(actor.id, { keepAudit: true });
        } catch (error) {
            /* the account stays blocked, signed out and without roles */
            console.error("PUNISH DELETE ERROR:", error.message);
        }
    }

    const description = `${who} tried to ${attempted} the main super admin account from ${ip || "unknown IP"}. They were signed out and their account was deleted permanently.`;
    await audit({ req, adminId: null, action: "SUPER_ADMIN_PROTECTION", entity: "User", entityId: actorId || null, description });
    await alert({ title: "Attack on super admin account stopped", description, riskLevel: "Critical" });
    console.warn("👑 SUPER ADMIN PROTECTION:", description);

    notifyOwner(
        "KAD Marketplace: attempt on your super admin account",
        `<p>${escapeHtml(description)}</p><p>Request: ${escapeHtml(req.method)} ${escapeHtml(req.originalUrl)}</p>`
    );

    return res.status(401).json({
        success: false,
        code: "ACCOUNT_REMOVED",
        message: "This action is not allowed. Your account has been removed."
    });
}

/*
 * Route guard for actions on one user (:id).
 * attempted: words for the audit log, e.g. "delete".
 */
const protectOwner = (attempted, param = "id") => async (req, res, next) => {
    try {
        const targetId = Number(req.params[param]);
        if (!Number.isInteger(targetId) || !(await isOwner(targetId))) return next();
        if (await isOwner(req.user?.id)) {
            return res.status(403).json({
                success: false,
                message: "The main super admin account cannot be deleted, blocked or have its role changed."
            });
        }
        return punish(req, res, attempted);
    } catch (error) {
        console.error("SUPER ADMIN GUARD ERROR:", error.message);
        return res.status(500).json({ success: false, message: "Security check failed." });
    }
};

/* Nobody can give the Super Admin role to another account. */
const blockSuperRoleAssignment = async (req, res, next) => {
    try {
        const roleId = Number(req.body?.roleId ?? req.body?.role_id);
        if (!Number.isInteger(roleId)) return next();
        const superRole = await getSuperRole();
        if (superRole && Number(superRole.id) === roleId) {
            return res.status(403).json({
                success: false,
                message: "There can only be one super admin. Choose another role."
            });
        }
        return next();
    } catch (error) {
        return res.status(500).json({ success: false, message: "Security check failed." });
    }
};

/*
 * Guards for the Roles page:
 * - nobody may rename or delete the Super Admin role (the owner gets a refusal,
 *   anyone else is treated as an attack on the owner's role)
 * - permissions of the Super Admin role cannot be changed (it already has all)
 * - no other role may be named "Super Admin"
 */
const guardRoleChange = (kind) => async (req, res, next) => {
    try {
        const { Role } = require("../models");
        const newName = req.body?.name;
        if (newName !== undefined && isSuperRoleName(newName)) {
            const role = req.params.id ? await Role.findByPk(req.params.id) : null;
            if (!role || !isSuperRoleName(role.name)) {
                return res.status(403).json({ success: false, message: "Only one Super Admin role can exist." });
            }
        }
        if (!req.params.id) return next();
        const role = await Role.findByPk(req.params.id);
        if (!role || !isSuperRoleName(role.name)) return next();

        if (kind === "permissions") {
            return res.status(403).json({
                success: false,
                message: "The Super Admin role always has every permission and cannot be changed."
            });
        }
        if (kind === "update" && (newName === undefined || isSuperRoleName(newName))) {
            /* description/colour only */
            return next();
        }
        if (await isOwner(req.user?.id)) {
            return res.status(403).json({ success: false, message: "The Super Admin role cannot be renamed or deleted." });
        }
        return punish(req, res, kind === "delete" ? "delete the role of" : "rename the role of");
    } catch (error) {
        console.error("SUPER ROLE GUARD ERROR:", error.message);
        return res.status(500).json({ success: false, message: "Security check failed." });
    }
};

/* only the owner may continue */
const ownerOnly = async (req, res, next) => {
    if (req.user && (await isOwner(req.user.id))) return next();
    return res.status(403).json({ success: false, message: "Only the main super admin can do this." });
};

module.exports = {
    SUPER_ROLE,
    isSuperRoleName,
    getSuperRole,
    getOwnerId,
    isOwner,
    ensureUniqueSuperAdmin,
    notifyOwner,
    punish,
    protectOwner,
    blockSuperRoleAssignment,
    guardRoleChange,
    ownerOnly,
    escapeHtml
};
