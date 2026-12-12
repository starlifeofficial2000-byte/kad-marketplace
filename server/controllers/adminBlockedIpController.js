/* =========================================================
   ADMIN: BLOCKED IP ADDRESSES
   - list blocked addresses
   - list addresses seen in login history and audit logs
   - block / unblock (never the admin's own current address)
   Every change is written to the audit log.
========================================================= */

const { Op, fn, col } = require("sequelize");
const { BlockedIp, LoginHistory, AuditLog, User } = require("../models");
const ipBlocklist = require("../services/ipBlocklist");

const { normalizeIp, isValidIp, isPrivateIp, clientIp } = ipBlocklist;

const writeAudit = async (req, action, entityId, description) => {
    try {
        await AuditLog.create({
            adminId: req.user?.id || null,
            action,
            entity: "BlockedIp",
            entityId: entityId || null,
            description,
            ipAddress: clientIp(req)
        });
        req._audited = true;
    } catch (error) {
        console.error("BLOCKED IP AUDIT ERROR:", error.message);
    }
};

const SEEN_DAYS = 30;

/* GET /api/admin/blocked-ips */
exports.overview = async (req, res) => {
    try {
        const since = new Date(Date.now() - SEEN_DAYS * 24 * 60 * 60 * 1000);
        const search = normalizeIp(req.query.q || "");

        const blocked = await BlockedIp.findAll({ order: [["createdAt", "DESC"]] });
        const blockerIds = [...new Set(blocked.map((row) => row.blockedBy).filter(Boolean))];
        const blockers = blockerIds.length
            ? await User.findAll({ where: { id: blockerIds }, attributes: ["id", "name", "email"] })
            : [];
        const blockerById = new Map(blockers.map((user) => [user.id, user]));

        const ipFilter = search ? { [Op.like]: `%${search}%` } : { [Op.ne]: null };

        const [logins, audits] = await Promise.all([
            LoginHistory.findAll({
                where: { createdAt: { [Op.gte]: since }, ipAddress: ipFilter },
                attributes: ["ipAddress", "userId", "success", "createdAt", "location", "browser", "device"],
                order: [["createdAt", "DESC"]],
                limit: 5000,
                raw: true
            }),
            AuditLog.findAll({
                where: { createdAt: { [Op.gte]: since }, ipAddress: ipFilter },
                attributes: [
                    "ipAddress",
                    [fn("COUNT", col("id")), "count"],
                    [fn("MAX", col("createdAt")), "lastSeen"]
                ],
                group: ["ipAddress"],
                raw: true
            })
        ]);

        const seen = new Map();
        const entry = (rawIp) => {
            const ip = normalizeIp(rawIp);
            if (!ip) return null;
            if (!seen.has(ip)) {
                seen.set(ip, {
                    ip,
                    logins: 0,
                    failedLogins: 0,
                    adminActions: 0,
                    lastSeen: null,
                    location: null,
                    device: null,
                    userIds: new Set()
                });
            }
            return seen.get(ip);
        };
        const touch = (item, when) => {
            if (when && (!item.lastSeen || new Date(when) > new Date(item.lastSeen))) item.lastSeen = when;
        };

        for (const row of logins) {
            const item = entry(row.ipAddress);
            if (!item) continue;
            if (row.success === false || row.success === 0) item.failedLogins += 1;
            else item.logins += 1;
            if (row.userId) item.userIds.add(row.userId);
            if (!item.location && row.location) item.location = row.location;
            if (!item.device && (row.browser || row.device)) {
                item.device = [row.browser, row.device].filter(Boolean).join(" · ");
            }
            touch(item, row.createdAt);
        }

        for (const row of audits) {
            const item = entry(row.ipAddress);
            if (!item) continue;
            item.adminActions += Number(row.count) || 0;
            touch(item, row.lastSeen);
        }

        const allUserIds = [...new Set([...seen.values()].flatMap((item) => [...item.userIds]))];
        const users = allUserIds.length
            ? await User.findAll({ where: { id: allUserIds }, attributes: ["id", "name", "email"] })
            : [];
        const userById = new Map(users.map((user) => [user.id, user]));
        const blockedSet = new Set(blocked.map((row) => normalizeIp(row.ipAddress)));

        const seenList = [...seen.values()]
            .map((item) => ({
                ip: item.ip,
                logins: item.logins,
                failedLogins: item.failedLogins,
                adminActions: item.adminActions,
                lastSeen: item.lastSeen,
                location: item.location,
                device: item.device,
                private: isPrivateIp(item.ip),
                blocked: blockedSet.has(item.ip),
                users: [...item.userIds].slice(0, 5).map((id) => {
                    const user = userById.get(id);
                    return user ? { id, name: user.name, email: user.email } : { id };
                }),
                userCount: item.userIds.size
            }))
            .sort((a, b) => {
                if (b.failedLogins !== a.failedLogins) return b.failedLogins - a.failedLogins;
                return new Date(b.lastSeen || 0) - new Date(a.lastSeen || 0);
            })
            .slice(0, 300);

        return res.json({
            success: true,
            myIp: clientIp(req),
            days: SEEN_DAYS,
            blocked: blocked.map((row) => {
                const by = blockerById.get(row.blockedBy);
                return {
                    id: row.id,
                    ip: row.ipAddress,
                    reason: row.reason,
                    hits: row.hits,
                    lastHitAt: row.lastHitAt,
                    createdAt: row.createdAt,
                    blockedBy: by ? { id: by.id, name: by.name, email: by.email } : null
                };
            }),
            seen: seenList
        });
    } catch (error) {
        console.error("BLOCKED IP OVERVIEW ERROR:", error);
        return res.status(500).json({ success: false, message: "Could not load IP addresses." });
    }
};

/* POST /api/admin/blocked-ips  { ip, reason } */
exports.block = async (req, res) => {
    try {
        const ip = normalizeIp(req.body?.ip);
        const reason = String(req.body?.reason || "").trim().slice(0, 255) || null;

        if (!isValidIp(ip)) {
            return res.status(400).json({ success: false, message: "Enter a valid IP address, like 41.66.12.34." });
        }
        if (ip === clientIp(req)) {
            return res.status(400).json({
                success: false,
                message: "That is your own current IP address. Blocking it would lock you out, so it was not blocked."
            });
        }
        if (isPrivateIp(ip)) {
            return res.status(400).json({
                success: false,
                message: "That is a private/internal address used by the server itself, so it cannot be blocked."
            });
        }

        const existing = await BlockedIp.findOne({ where: { ipAddress: ip } });
        if (existing) {
            return res.status(409).json({ success: false, message: `${ip} is already blocked.` });
        }

        const row = await BlockedIp.create({ ipAddress: ip, reason, blockedBy: req.user?.id || null });
        await ipBlocklist.refresh();
        await writeAudit(req, "IP_BLOCKED", row.id, `Blocked IP ${ip}${reason ? ` (reason: ${reason})` : ""}`);

        return res.status(201).json({ success: true, message: `${ip} is now blocked.` });
    } catch (error) {
        console.error("BLOCK IP ERROR:", error);
        return res.status(500).json({ success: false, message: "Could not block that IP address." });
    }
};

/* DELETE /api/admin/blocked-ips/:id */
exports.unblock = async (req, res) => {
    try {
        const row = await BlockedIp.findByPk(req.params.id);
        if (!row) {
            return res.status(404).json({ success: false, message: "That IP address is not blocked." });
        }
        const ip = row.ipAddress;
        await row.destroy();
        await ipBlocklist.refresh();
        await writeAudit(req, "IP_UNBLOCKED", Number(req.params.id), `Unblocked IP ${ip}`);
        return res.json({ success: true, message: `${ip} is unblocked.` });
    } catch (error) {
        console.error("UNBLOCK IP ERROR:", error);
        return res.status(500).json({ success: false, message: "Could not unblock that IP address." });
    }
};
