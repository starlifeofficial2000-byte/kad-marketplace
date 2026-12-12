/* =========================================================
   AUTOMATIC AUDIT LOG FOR ADMIN ACTIONS
   Records every successful change (POST, PUT, PATCH, DELETE)
   made through the admin APIs, so the Audit Logs page shows
   what really happened. Requests that already wrote their own,
   more detailed audit entry are skipped.
========================================================= */

const { AuditLog } = require("../models");
const { getSiteRules } = require("../services/siteRules");

const VERBS = {
    POST: "CREATE",
    PUT: "UPDATE",
    PATCH: "UPDATE",
    DELETE: "DELETE"
};

const SKIP = [/\/test-audit$/, /\/auth\//];

const singular = (word) => {
    if (!word) return "System";
    let value = word.replace(/-/g, " ");
    if (/ies$/i.test(value)) value = value.replace(/ies$/i, "y");
    else if (/sses$/i.test(value)) value = value.replace(/es$/i, "");
    else if (/s$/i.test(value) && !/ss$/i.test(value)) value = value.replace(/s$/i, "");
    return value
        .split(" ")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(" ");
};

const describe = (method, path) => {
    const parts = path
        .replace(/^\/api\//, "")
        .split("?")[0]
        .split("/")
        .filter(Boolean)
        .filter((part) => part !== "admin");

    const idIndex = parts.findIndex((part) => /^\d+$/.test(part));
    const entityWord = parts[0] || "system";
    const entity = singular(entityWord);
    const entityId = idIndex >= 0 ? Number(parts[idIndex]) : null;

    const words = parts.filter((part) => !/^\d+$/.test(part));
    const actionWord = words.length > 1 ? words[words.length - 1] : VERBS[method];

    const action = `${entity}_${actionWord}`
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_");

    return { entity, entityId, action };
};

module.exports = function autoAudit(req, res, next) {
    const method = req.method.toUpperCase();

    if (!VERBS[method]) {
        return next();
    }

    const path = req.originalUrl || req.url || "";

    if (SKIP.some((pattern) => pattern.test(path))) {
        return next();
    }

    res.on("finish", async () => {
        try {
            if (res.statusCode >= 400 || req._audited || !req.user?.id) {
                return;
            }

            /* Settings > Security > Audit logging can switch this off */
            const rules = await getSiteRules();
            if (!rules.security.auditLogging) {
                return;
            }

            const { entity, entityId, action } = describe(method, path);
            const who = req.user.name || req.user.email || `User #${req.user.id}`;

            AuditLog.create({
                adminId: req.user.id,
                action,
                entity,
                entityId,
                description: `${who}: ${action.replace(/_/g, " ").toLowerCase()}${entityId ? ` (#${entityId})` : ""}`,
                ipAddress:
                    req.headers["x-forwarded-for"]?.split(",")[0]?.trim() ||
                    req.ip ||
                    null
            }).catch((error) => {
                console.error("AUTO AUDIT ERROR:", error.message);
            });
        } catch (error) {
            console.error("AUTO AUDIT ERROR:", error.message);
        }
    });

    return next();
};
