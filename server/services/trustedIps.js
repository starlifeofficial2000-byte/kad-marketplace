/* =========================================================
   TRUSTED ADDRESSES (super admin's own connections)
   A trusted address is never blocked: not by wrong tries,
   not by the VPN check and not by Admin > Blocked IPs.
   Stored in Settings ("trusted_ips") and in TRUSTED_IPS env
   (comma separated). Managed on Admin > Access Codes or with
     docker exec kad-api node scripts/security-tool.js trust <ip>
========================================================= */
const ipBlocklist = require("./ipBlocklist");

const KEY = "trusted_ips";
const MAX = 50;
let list = []; // [{ ip, label, addedAt }]
let set = new Set();

const fromEnv = () =>
    String(process.env.TRUSTED_IPS || "")
        .split(",")
        .map((ip) => ipBlocklist.normalizeIp(ip.trim()))
        .filter((ip) => ip && ipBlocklist.isValidIp(ip));

function rebuild() {
    set = new Set([...list.map((row) => row.ip), ...fromEnv()]);
}

async function refresh() {
    try {
        const { Setting } = require("../models");
        const row = await Setting.findOne({ where: { settingKey: KEY } });
        let stored = [];
        if (row?.settingValue) {
            try { stored = JSON.parse(row.settingValue); } catch { stored = []; }
        }
        list = (Array.isArray(stored) ? stored : []).filter((row) => row && row.ip);
    } catch (error) {
        console.warn("TRUSTED IPS: could not load:", error.message);
    }
    rebuild();
    return list;
}

async function save() {
    const { Setting } = require("../models");
    const [row] = await Setting.findOrCreate({
        where: { settingKey: KEY },
        defaults: { settingKey: KEY, settingValue: "[]", category: "Security" }
    });
    row.settingValue = JSON.stringify(list);
    await row.save();
    rebuild();
}

async function add(ip, label = "") {
    const address = ipBlocklist.normalizeIp(String(ip || "").trim());
    if (!address || !ipBlocklist.isValidIp(address)) throw new Error("That is not a valid IP address.");
    await refresh();
    if (!list.some((row) => row.ip === address)) {
        if (list.length >= MAX) throw new Error(`At most ${MAX} trusted addresses.`);
        list.push({ ip: address, label: String(label || "").slice(0, 80), addedAt: new Date().toISOString() });
        await save();
    }
    /* a trusted address must not stay blocked */
    const { BlockedIp } = require("../models");
    await BlockedIp.destroy({ where: { ipAddress: address } });
    await ipBlocklist.refresh();
    return address;
}

async function remove(ip) {
    const address = ipBlocklist.normalizeIp(String(ip || "").trim());
    await refresh();
    const before = list.length;
    list = list.filter((row) => row.ip !== address);
    if (list.length !== before) await save();
    return before !== list.length;
}

const isTrusted = (ip) => {
    const address = ipBlocklist.normalizeIp(ip);
    return Boolean(address) && set.has(address);
};

const all = () => [
    ...list,
    ...fromEnv().filter((ip) => !list.some((row) => row.ip === ip)).map((ip) => ({ ip, label: "TRUSTED_IPS setting on the server", fromEnv: true }))
];

module.exports = { refresh, add, remove, isTrusted, all };
