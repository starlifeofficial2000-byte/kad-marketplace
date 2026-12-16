/* =========================================================
   SECURITY GUARD
   - blockIp(): adds an address to Admin > Blocked IPs at once
   - recordFailure(): counts wrong sign-in tries per address
     (wrong password, unknown email, wrong login/reset code,
     wrong admin access code). At the limit set in the
     security rules (3 by default) the address is blocked.
   - audit(): writes an audit log row (admin may be empty)
========================================================= */

const ipBlocklist = require("./ipBlocklist");
const { getSecurityRules } = require("./securityRules");

const WINDOW_MS = 24 * 60 * 60 * 1000;
const failures = new Map(); // ip -> { count, first, reasons: [] }

const clientIp = (req) => ipBlocklist.clientIp(req);

async function audit({ req, adminId = null, action, entity = "Security", entityId = null, description, ipAddress }) {
    try {
        const { AuditLog } = require("../models");
        await AuditLog.create({
            adminId: adminId || null,
            action,
            entity,
            entityId,
            description: String(description || "").slice(0, 5000),
            ipAddress: ipAddress || (req ? clientIp(req) : null)
        });
        if (req) req._audited = true;
    } catch (error) {
        console.error("SECURITY AUDIT ERROR:", error.message);
    }
}

async function alert({ userId = null, title, description, riskLevel = "High" }) {
    try {
        const { SecurityAlert } = require("../models");
        await SecurityAlert.create({ userId, title, description, riskLevel });
    } catch (error) {
        /* SecurityAlert may require a user; the audit log still has it */
    }
}

/*
 * Blocks an address straight away. Private/loopback addresses are
 * never written to the list (that could cut off the server itself).
 * Returns true when the address is (now) blocked.
 */
async function blockIp(ip, reason, { req = null, blockedBy = null } = {}) {
    const address = ipBlocklist.normalizeIp(ip);
    if (!address || !ipBlocklist.isValidIp(address) || ipBlocklist.isPrivateIp(address)) return false;
    if (require("./trustedIps").isTrusted(address)) return false;
    if (ipBlocklist.isBlocked(address)) return true;

    /* never block a verified search engine crawler automatically
       (an admin can still block one by hand on Admin > Blocked IPs) */
    if (!blockedBy) {
        try {
            if (await require("./ipReputation").verifyCrawlerIp(address)) return false;
        } catch {
            /* DNS trouble: carry on with the block */
        }
    }

    try {
        const { BlockedIp } = require("../models");
        const [row, created] = await BlockedIp.findOrCreate({
            where: { ipAddress: address },
            defaults: {
                ipAddress: address,
                reason: String(reason || "Blocked automatically").slice(0, 255),
                blockedBy
            }
        });
        await ipBlocklist.refresh();
        if (created) {
            console.warn(`🚫 IP BLOCKED ${address}: ${reason}`);
            await audit({
                req,
                adminId: blockedBy,
                action: "IP_AUTO_BLOCKED",
                entity: "BlockedIp",
                entityId: row.id,
                description: `Blocked ${address} automatically: ${reason}`,
                ipAddress: address
            });
        }
        return true;
    } catch (error) {
        console.error("AUTO BLOCK ERROR:", error.message);
        return false;
    }
}

/*
 * Call after every failed sign-in style attempt.
 * Returns { blocked, count, limit }.
 */
async function recordFailure(req, reason) {
    const ip = clientIp(req);
    const rules = await getSecurityRules();
    const limit = Number(rules.maxFailedLogins) || 0;
    if (!ip) return { blocked: false, count: 0, limit };
    /* trusted addresses (the super admin's own) are never counted */
    if (require("./trustedIps").isTrusted(ip)) return { blocked: false, count: 0, limit: 0 };

    const now = Date.now();
    let entry = failures.get(ip);
    if (!entry || now - entry.first > WINDOW_MS) {
        entry = { count: 0, first: now, reasons: [] };
    }
    entry.count += 1;
    entry.reasons.push(reason);
    failures.set(ip, entry);

    if (failures.size > 20000) failures.delete(failures.keys().next().value);

    if (limit > 0 && entry.count >= limit) {
        failures.delete(ip);
        const blocked = await blockIp(
            ip,
            `${entry.count} failed sign-in attempts (${[...new Set(entry.reasons)].join(", ")})`.slice(0, 255),
            { req }
        );
        if (blocked) {
            await alert({
                title: "IP address blocked",
                description: `${ip} was blocked after ${entry.count} failed attempts: ${[...new Set(entry.reasons)].join(", ")}`,
                riskLevel: "High"
            });
        }
        return { blocked, count: entry.count, limit };
    }
    return { blocked: false, count: entry.count, limit };
}

const clearFailures = (req) => {
    const ip = clientIp(req);
    if (ip) failures.delete(ip);
};

/* message for the response after a failure */
const failureMessage = (base, result) => {
    if (result.blocked) {
        return "Too many failed attempts. Access from your network has been blocked. Please contact support.";
    }
    if (result.limit > 0) {
        const left = Math.max(0, result.limit - result.count);
        return `${base} ${left} attempt${left === 1 ? "" : "s"} left before your network is blocked.`;
    }
    return base;
};

module.exports = { clientIp, audit, alert, blockIp, recordFailure, clearFailures, failureMessage };
