/* =========================================================
   IP BLOCKLIST (in memory)
   The list is loaded from the BlockedIps table on start and
   after every block/unblock, so checking a request never
   touches the database.
========================================================= */

const net = require("net");

let blocked = new Set();
/* addresses an admin blocked by hand (Admin > Blocked IPs > Block address);
   these always win, even over verified search engine crawlers */
let manual = new Set();
let loaded = false;
const pendingHits = new Map();

/* "::ffff:1.2.3.4" -> "1.2.3.4", trims and lowercases */
const normalizeIp = (value) => {
    if (!value) return "";
    let ip = String(value).trim().toLowerCase();
    if (ip.includes(",")) ip = ip.split(",")[0].trim();
    if (ip.startsWith("::ffff:") && net.isIPv4(ip.slice(7))) ip = ip.slice(7);
    if (ip.startsWith("[") && ip.includes("]")) ip = ip.slice(1, ip.indexOf("]"));
    return ip;
};

const isValidIp = (value) => net.isIP(normalizeIp(value)) !== 0;

/* the address a request really came from (app has trust proxy set) */
const clientIp = (req) =>
    normalizeIp(req?.ip || req?.socket?.remoteAddress || "");

const isPrivateIp = (value) => {
    const ip = normalizeIp(value);
    return (
        ip === "127.0.0.1" ||
        ip === "::1" ||
        /^10\./.test(ip) ||
        /^192\.168\./.test(ip) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
        /^169\.254\./.test(ip) ||
        /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) ||
        /^0\./.test(ip) ||
        /^fe80:/.test(ip) ||
        /^f[cd][0-9a-f]{2}:/.test(ip)
    );
};

const refresh = async () => {
    const { BlockedIp } = require("../models");
    const rows = await BlockedIp.findAll({ attributes: ["ipAddress", "blockedBy"] });
    blocked = new Set(rows.map((row) => normalizeIp(row.ipAddress)));
    manual = new Set(rows.filter((row) => row.blockedBy).map((row) => normalizeIp(row.ipAddress)));
    loaded = true;
    return blocked.size;
};

const isBlocked = (ip) => loaded && blocked.has(normalizeIp(ip));

/* true when an admin added the address by hand (not the automatic guard) */
const isManualBlock = (ip) => loaded && manual.has(normalizeIp(ip));

/* removes an automatic block (never one an admin added by hand) */
const removeAutomatic = async (ip) => {
    const address = normalizeIp(ip);
    if (!address || isManualBlock(address)) return false;
    const { BlockedIp } = require("../models");
    const count = await BlockedIp.destroy({ where: { ipAddress: address, blockedBy: null } });
    blocked.delete(address);
    await refresh();
    return count > 0;
};

/* count blocked attempts, written to the database at most every 30 s */
const recordHit = (ip) => {
    pendingHits.set(ip, (pendingHits.get(ip) || 0) + 1);
};

const flushHits = async () => {
    if (!pendingHits.size) return;
    const entries = [...pendingHits.entries()];
    pendingHits.clear();
    try {
        const { BlockedIp } = require("../models");
        const sequelize = require("../config/database");
        for (const [ip, count] of entries) {
            await BlockedIp.update(
                { hits: sequelize.literal(`hits + ${Number(count) || 0}`), lastHitAt: new Date() },
                { where: { ipAddress: ip } }
            );
        }
    } catch (error) {
        console.warn("IP BLOCKLIST: could not save hit counts:", error.message);
    }
};

setInterval(flushHits, 30000).unref();

module.exports = {
    normalizeIp,
    isValidIp,
    isPrivateIp,
    clientIp,
    refresh,
    isBlocked,
    isManualBlock,
    removeAutomatic,
    recordHit
};
