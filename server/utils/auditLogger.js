const { AuditLog } = require("../models");

/*
 * AuditLog.entity is required. Older callers never passed it, so their logs
 * failed silently. When no entity is given it is taken from the action name,
 * e.g. "REPORT_DISMISSED" -> "Report", "USER_BLOCKED" -> "User".
 */
const entityFromAction = (action) => {
    const first = String(action || "").split("_")[0].toLowerCase();
    return first ? first.charAt(0).toUpperCase() + first.slice(1) : "System";
};

const createAuditLog = async (
    adminId,
    action,
    description,
    req,
    entity,
    entityId = null
) => {

        try {

        if (req) {
            req._audited = true;
        }

        await AuditLog.create({

            adminId,

            action,

            entity: entity || entityFromAction(action),

            entityId,

            description,

            ipAddress: req?.ip,

            userAgent: req?.headers?.["user-agent"]

        });

    }

    catch (error) {

        console.log("Audit Log Error:", error.message);

    }

};

module.exports = createAuditLog;
