/* =========================================================
   IP REPUTATION: VPN, PROXY, TOR, HOSTING, KNOWN ATTACKERS
   1. Public lists kept in memory (refreshed every 6 hours):
      - X4BNet VPN provider ranges
      - FireHOL level 1 (addresses known for attacks/abuse)
      - Tor exit nodes
   2. A lookup service for addresses not on the lists:
      - proxycheck.io when PROXYCHECK_API_KEY is set
        (free key: 1,000 lookups a day; also gives a risk score)
      - otherwise ip-api.com (free, no key, 45 lookups a minute)
   Results are cached for 24 hours, so each address is looked
   up at most once a day.
========================================================= */

const https = require("https");
const http = require("http");
const dns = require("dns").promises;
const net = require("net");

const LISTS = [
    { name: "VPN provider", url: "https://raw.githubusercontent.com/X4BNet/lists_vpn/main/output/vpn/ipv4.txt" },
    { name: "known attacker", url: "https://raw.githubusercontent.com/firehol/blocklist-ipsets/master/firehol_level1.netset" },
    { name: "Tor exit", url: "https://raw.githubusercontent.com/firehol/blocklist-ipsets/master/tor_exits.ipset" }
];

const REFRESH_MS = 6 * 60 * 60 * 1000;
const CACHE_MS = 24 * 60 * 60 * 1000;
const LOOKUP_TIMEOUT_MS = 2500;

/* sorted, merged [start, end, listName] ranges of IPv4 numbers */
let ranges = [];
let listsLoadedAt = 0;
const lookups = new Map(); // ip -> { bad, reason, at }
const pending = new Map(); // ip -> Promise

let apiWindowStart = 0;
let apiCalls = 0;

const ipv4ToNumber = (ip) => {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
    return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
};

/* private, loopback, link-local, multicast and reserved space never belongs in the lists */
const isReservedNumber = (n) => {
    const a = n >>> 24;
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 169 && ((n >>> 16) & 255) === 254) ||
        (a === 172 && ((n >>> 16) & 255) >= 16 && ((n >>> 16) & 255) <= 31) ||
        (a === 192 && ((n >>> 16) & 255) === 168) ||
        (a === 100 && ((n >>> 16) & 255) >= 64 && ((n >>> 16) & 255) <= 127);
};

const parseLine = (line) => {
    const text = line.split("#")[0].trim();
    if (!text) return null;
    const [ip, bitsText] = text.split("/");
    const start = ipv4ToNumber(ip);
    if (start === null) return null;
    const bits = bitsText === undefined ? 32 : Number(bitsText);
    if (!Number.isInteger(bits) || bits < 8 || bits > 32) return null; // skip huge/odd ranges
    const size = 2 ** (32 - bits);
    const first = start - (start % size);
    const last = first + size - 1;
    if (isReservedNumber(first) || isReservedNumber(last)) return null;
    return [first, last];
};

const fetchText = (url) => new Promise((resolve, reject) => {
    const request = https.get(url, { timeout: 30000, headers: { "User-Agent": "kad-marketplace-security" } }, (response) => {
        if (response.statusCode !== 200) {
            response.resume();
            return reject(new Error(`HTTP ${response.statusCode}`));
        }
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
            body += chunk;
            if (body.length > 8 * 1024 * 1024) request.destroy(new Error("list too large"));
        });
        response.on("end", () => resolve(body));
    });
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
});

async function refreshLists() {
    const collected = [];
    for (const list of LISTS) {
        try {
            const text = await fetchText(list.url);
            let count = 0;
            for (const line of text.split("\n")) {
                const range = parseLine(line);
                if (range) {
                    collected.push([range[0], range[1], list.name]);
                    count++;
                }
            }
            console.log(`🛡️ IP reputation: ${count} ${list.name} ranges loaded`);
        } catch (error) {
            console.warn(`IP reputation: could not load ${list.name} list:`, error.message);
        }
    }
    if (!collected.length) return ranges.length;

    collected.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const range of collected) {
        const last = merged[merged.length - 1];
        if (last && range[0] <= last[1] + 1) {
            if (range[1] > last[1]) last[1] = range[1];
        } else {
            merged.push([...range]);
        }
    }
    ranges = merged;
    listsLoadedAt = Date.now();
    return ranges.length;
}

const listMatch = (ip) => {
    if (!net.isIPv4(ip) || !ranges.length) return null;
    const n = ipv4ToNumber(ip);
    let low = 0;
    let high = ranges.length - 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        const range = ranges[mid];
        if (n < range[0]) high = mid - 1;
        else if (n > range[1]) low = mid + 1;
        else return range[2];
    }
    return null;
};

const getJson = (url) => new Promise((resolve, reject) => {
    const client = url.startsWith("https:") ? https : http;
    const request = client.get(url, { timeout: LOOKUP_TIMEOUT_MS }, (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { body += chunk; });
        response.on("end", () => {
            try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
        });
    });
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
});

/* asks the lookup service; returns { bad, reason } or null when unknown */
async function askService(ip) {
    const key = process.env.PROXYCHECK_API_KEY;
    if (key) {
        const data = await getJson(
            `https://proxycheck.io/v2/${encodeURIComponent(ip)}?key=${encodeURIComponent(key)}&vpn=3&risk=1`
        );
        const info = data && data[ip];
        if (!info) return null;
        if (String(info.proxy).toLowerCase() === "yes") {
            return { bad: true, reason: `${info.type || "VPN/proxy"} detected (${info.provider || info.isocode || "proxycheck"})` };
        }
        if (Number(info.risk) >= 67) {
            return { bad: true, reason: `High risk address (risk ${info.risk})` };
        }
        return { bad: false, reason: "" };
    }

    /* ip-api.com free tier: 45 lookups a minute, plain http only */
    const now = Date.now();
    if (now - apiWindowStart > 60000) {
        apiWindowStart = now;
        apiCalls = 0;
    }
    if (apiCalls >= 40) return null;
    apiCalls++;
    const data = await getJson(
        `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,proxy,hosting,isp,org,country`
    );
    if (!data || data.status !== "success") return null;
    if (data.proxy) return { bad: true, reason: `VPN/proxy detected (${data.isp || data.org || "ip-api"})` };
    if (data.hosting) return { bad: true, reason: `Hosting/data centre address (${data.isp || data.org || "ip-api"})` };
    return { bad: false, reason: "" };
}

/*
 * Checks one public address. Returns { bad, reason }.
 * Never throws; when nothing can be found out it answers "not bad"
 * and asks again on a later request.
 */
async function checkIp(ip) {
    if (!ip) return { bad: false, reason: "" };

    const listed = listMatch(ip);
    if (listed) return { bad: true, reason: `${listed} address` };

    const cached = lookups.get(ip);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached;

    if (pending.has(ip)) return pending.get(ip);

    const promise = (async () => {
        try {
            const result = await askService(ip);
            if (result) {
                const entry = { ...result, at: Date.now() };
                lookups.set(ip, entry);
                if (lookups.size > 50000) {
                    const oldest = lookups.keys().next().value;
                    lookups.delete(oldest);
                }
                return entry;
            }
        } catch (error) {
            /* lookup service down or slow: let the visitor in this time */
        }
        return { bad: false, reason: "" };
    })().finally(() => pending.delete(ip));

    pending.set(ip, promise);
    return promise;
}

/* ---------------------------------------------------------
   Search engine crawlers (Google, Bing ...) run from data
   centres. They are let through only when the address really
   belongs to them: the address's reverse DNS name must end in
   the search engine's own domain AND that name must resolve
   back to the same address (Google's and Bing's own advice).
   The User-Agent is never trusted on its own, it is easy to fake.

   Domains anyone can rent addresses under (for example
   googleusercontent.com = Google Cloud servers) are NOT on the
   list, otherwise any cloud server could pass as Googlebot.
--------------------------------------------------------- */
const CRAWLER_UA = /(googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|storebot-google|feedfetcher-google|google-site-verification|apis-google|bingbot|bingpreview|adidxbot|msnbot|yandex(bot)?|applebot|duckduckbot|slurp)/i;
const CRAWLER_DOMAINS = [
    { engine: "Google", pattern: /\.(googlebot\.com|google\.com)$/i },
    { engine: "Bing", pattern: /\.search\.msn\.com$/i },
    { engine: "Yandex", pattern: /\.yandex\.(ru|net|com)$/i },
    { engine: "Apple", pattern: /\.applebot\.apple\.com$/i },
    { engine: "Yahoo", pattern: /\.crawl\.yahoo\.net$/i }
];
const CRAWLER_OK_MS = 24 * 60 * 60 * 1000;
const CRAWLER_NO_MS = 6 * 60 * 60 * 1000;
const CRAWLER_ERROR_MS = 10 * 60 * 1000; // DNS hiccup: ask again soon
const crawlerCache = new Map(); // ip -> { engine|null, at, ttl }
const crawlerPending = new Map();

const resolver = new dns.Resolver({ timeout: 2000, tries: 2 });

const looksLikeCrawler = (userAgent) => CRAWLER_UA.test(String(userAgent || ""));

const engineForHost = (host) => {
    const name = String(host || "").replace(/\.$/, "");
    const match = CRAWLER_DOMAINS.find((entry) => entry.pattern.test(name));
    return match ? match.engine : null;
};

/* forward DNS for a crawler host name, both IPv4 and IPv6 */
async function forwardAddresses(host) {
    const [v4, v6] = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)]);
    const list = [];
    if (v4.status === "fulfilled") list.push(...v4.value);
    if (v6.status === "fulfilled") list.push(...v6.value);
    return list.map((address) => address.toLowerCase());
}

/* the same address written the same way (IPv6 can be written several ways) */
const sameAddress = (a, b) => {
    if (a === b) return true;
    if (!net.isIPv6(a) || !net.isIPv6(b)) return false;
    try {
        const list = new net.BlockList();
        list.addAddress(a, "ipv6");
        return list.check(b, "ipv6");
    } catch {
        return false;
    }
};

/*
 * Name of the search engine that really owns this address
 * ("Google", "Bing" ...), or null. Uses DNS only; the answer
 * is cached so each address is looked up at most a few times a day.
 */
async function verifyCrawlerIp(ip) {
    if (!ip || net.isIP(ip) === 0) return null;
    const cached = crawlerCache.get(ip);
    if (cached && Date.now() - cached.at < cached.ttl) return cached.engine;
    if (crawlerPending.has(ip)) return crawlerPending.get(ip);

    const promise = (async () => {
        let engine = null;
        let ttl = CRAWLER_NO_MS;
        try {
            const hosts = await resolver.reverse(ip);
            for (const host of hosts) {
                const candidate = engineForHost(host);
                if (!candidate) continue;
                const forward = await forwardAddresses(host.replace(/\.$/, ""));
                if (forward.some((address) => sameAddress(address, ip.toLowerCase()))) {
                    engine = candidate;
                    break;
                }
            }
            if (engine) ttl = CRAWLER_OK_MS;
        } catch (error) {
            /* no reverse name (ENOTFOUND) is a clear "no"; anything else may be a DNS hiccup */
            ttl = error && error.code === "ENOTFOUND" ? CRAWLER_NO_MS : CRAWLER_ERROR_MS;
        }
        crawlerCache.set(ip, { engine, at: Date.now(), ttl });
        if (crawlerCache.size > 5000) crawlerCache.delete(crawlerCache.keys().next().value);
        return engine;
    })().finally(() => crawlerPending.delete(ip));

    crawlerPending.set(ip, promise);
    return promise;
}

/* kept for older callers: true when the address is a verified crawler */
async function isVerifiedCrawler(ip) {
    return Boolean(await verifyCrawlerIp(ip));
}

function start() {
    refreshLists().catch(() => {});
    setInterval(() => refreshLists().catch(() => {}), REFRESH_MS).unref();
}

const status = () => ({
    listRanges: ranges.length,
    listsLoadedAt: listsLoadedAt ? new Date(listsLoadedAt).toISOString() : null,
    lookupService: process.env.PROXYCHECK_API_KEY ? "proxycheck.io" : "ip-api.com",
    cachedLookups: lookups.size
});

module.exports = {
    start,
    refreshLists,
    checkIp,
    listMatch,
    looksLikeCrawler,
    isVerifiedCrawler,
    verifyCrawlerIp,
    status,
    _parseLine: parseLine,
    _engineForHost: engineForHost,
    _resolver: resolver,
    _crawlerCache: crawlerCache
};
