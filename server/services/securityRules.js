/* =========================================================
   SECURITY RULES (super admin switches)
   Stored in the Settings table as one JSON value. Every rule
   is ON unless the super admin switches it off on
   Admin > Access Codes > Security rules.
========================================================= */

const KEY = "security_rules";

const DEFAULTS = Object.freeze({
    /* new accounts must confirm their email before signing in */
    requireEmailVerification: true,
    /* one account per IP address and per phone number */
    oneAccountPerIp: true,
    oneAccountPerPhone: true,
    /* refuse VPN, proxy, Tor, hosting and known attacker addresses */
    blockVpnAndProxies: true,
    /* refuse private network addresses (10.x, 192.168.x ...) */
    blockPrivateIps: true,
    /* block an address after this many wrong sign-in tries (0 = off) */
    maxFailedLogins: 3,
    /* website asks for location before it opens */
    requireLocation: true
});

let cache = null;
let cacheAt = 0;

const clean = (value = {}) => {
    const rules = { ...DEFAULTS };
    for (const key of Object.keys(DEFAULTS)) {
        if (!(key in value)) continue;
        if (typeof DEFAULTS[key] === "boolean") {
            rules[key] = value[key] === true || value[key] === "true";
        } else {
            const number = Math.floor(Number(value[key]));
            rules[key] = Number.isFinite(number) ? Math.min(20, Math.max(0, number)) : DEFAULTS[key];
        }
    }
    return rules;
};

async function getSecurityRules() {
    if (cache && Date.now() - cacheAt < 30000) return cache;
    try {
        const { Setting } = require("../models");
        const row = await Setting.findOne({ where: { settingKey: KEY } });
        let stored = {};
        if (row?.settingValue) {
            try { stored = JSON.parse(row.settingValue); } catch { stored = {}; }
        }
        cache = clean(stored);
    } catch (error) {
        console.warn("SECURITY RULES: using defaults:", error.message);
        cache = { ...DEFAULTS };
    }
    cacheAt = Date.now();
    return cache;
}

async function saveSecurityRules(value) {
    const { Setting } = require("../models");
    const rules = clean({ ...(await getSecurityRules()), ...value });
    const [row] = await Setting.findOrCreate({
        where: { settingKey: KEY },
        defaults: { settingKey: KEY, settingValue: JSON.stringify(rules), category: "Security" }
    });
    row.settingValue = JSON.stringify(rules);
    await row.save();
    cache = rules;
    cacheAt = Date.now();
    return rules;
}

/* for code paths that cannot wait (request middleware) */
const cachedSecurityRules = () => cache || DEFAULTS;

module.exports = { getSecurityRules, saveSecurityRules, cachedSecurityRules, DEFAULTS };
