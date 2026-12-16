/* =========================================================
   IP GUARD (runs before every API route, and for every
   website page through the web server's gate check)
   1. Addresses on Admin > Blocked IPs get 403.
   2. Private network addresses get 403 (production only).
   3. VPN / proxy / Tor / hosting / known attacker addresses
      are blocked on their first request and added to
      Admin > Blocked IPs.
   Verified search engine crawlers (Googlebot, Bingbot ...,
   checked by reverse + forward DNS, never by User-Agent alone)
   are let past the VPN / hosting check and are never added to
   Blocked IPs automatically. A block an admin added by hand
   still wins. Normal rate limits still apply to them.
========================================================= */

const ipBlocklist = require("../services/ipBlocklist");
const ipReputation = require("../services/ipReputation");
const trustedIps = require("../services/trustedIps");
const { cachedSecurityRules, getSecurityRules } = require("../services/securityRules");
const { blockIp, audit } = require("../services/securityGuard");

/* server health checks only */
const EXEMPT = new Set(["/api/health", "/api/status"]);

const GATE_PATH = "/api/visitor/gate";

const blockedPage = (title, message) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;padding:24px;box-sizing:border-box}
.card{max-width:460px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;text-align:center;box-shadow:0 10px 30px rgba(15,23,42,.08)}
h1{font-size:22px;margin:0 0 12px;color:#b91c1c}p{line-height:1.6;color:#475569;margin:0}</style></head>
<body><div class="card"><h1>${title}</h1><p>${message}</p></div></body></html>`;

const deny = (req, res, code, message) => {
    if (req.path === GATE_PATH) {
        return res
            .status(403)
            .type("html")
            .set("Cache-Control", "no-store")
            .send(blockedPage("Access blocked", message));
    }
    return res.status(403).json({ success: false, code, message });
};

module.exports = async function ipGuard(req, res, next) {
    if (EXEMPT.has(req.path)) return next();

    const ip = ipBlocklist.clientIp(req);
    if (!ip) return next();

    /* the super admin's own addresses are never refused */
    if (trustedIps.isTrusted(ip)) return next();

    if (ipBlocklist.isBlocked(ip)) {
        /* blocked automatically earlier but really a search engine: take the block off */
        if (!ipBlocklist.isManualBlock(ip)) {
            const engine = await ipReputation.verifyCrawlerIp(ip);
            if (engine) {
                const removed = await ipBlocklist.removeAutomatic(ip).catch(() => false);
                if (removed) {
                    console.log(`🔎 ${ip} is a verified ${engine} crawler: automatic block removed`);
                    audit({
                        req,
                        action: "IP_UNBLOCKED",
                        entity: "BlockedIp",
                        description: `Removed the automatic block on ${ip}: verified ${engine} search engine crawler (reverse + forward DNS)`,
                        ipAddress: ip
                    }).catch(() => {});
                }
                return next();
            }
        }
        ipBlocklist.recordHit(ip);
        return deny(
            req,
            res,
            "IP_BLOCKED",
            "Access from your network has been blocked. Please contact support if you think this is a mistake."
        );
    }

    /* keep the cached rules fresh without slowing this request */
    getSecurityRules().catch(() => {});
    const rules = cachedSecurityRules();

    if (ipBlocklist.isPrivateIp(ip)) {
        if (process.env.NODE_ENV === "production" && rules.blockPrivateIps) {
            return deny(req, res, "PRIVATE_IP", "Access from private network addresses is not allowed.");
        }
        return next();
    }

    if (!rules.blockVpnAndProxies) return next();

    /* search engines read public pages from data centres; the
       User-Agent only says when to check early, DNS decides */
    if (ipReputation.looksLikeCrawler(req.headers["user-agent"]) && (await ipReputation.verifyCrawlerIp(ip))) {
        return next();
    }

    const result = await ipReputation.checkIp(ip);
    if (result.bad) {
        /* Google also fetches with other User-Agents (page rendering,
           previews): check DNS before blocking any address */
        if (await ipReputation.verifyCrawlerIp(ip)) return next();

        await blockIp(ip, `${result.reason} (first visit: ${req.method} ${req.originalUrl.split("?")[0]})`.slice(0, 255), { req });
        return deny(
            req,
            res,
            "VPN_BLOCKED",
            "VPN, proxy and hosting networks are not allowed on KAD Marketplace. Turn off your VPN or proxy and use your normal internet connection. Your address has been blocked; contact support if this is a mistake."
        );
    }

    return next();
};

module.exports.GATE_PATH = GATE_PATH;
