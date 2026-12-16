/* =========================================================
   INPUT SAFETY

   Cleans text on the way in so nobody can store HTML or script
   code in names, titles, descriptions, messages, reviews, store
   details and the like.

   Two layers use the same cleaner:

   1. requestCleaner (Express middleware): cleans JSON and form
      bodies and the query string of every API request.
   2. installModelGuards (Sequelize hooks): cleans every text
      column right before it is saved, whatever route wrote it.
      This also covers file-upload forms (multer runs after the
      middleware) and socket.io chat messages.

   What is removed:
   - HTML tags (<b>, <img onerror=...>, <svg onload=...>, ...)
   - the whole content of <script>, <style>, <iframe>, ...
   - "javascript:", "vbscript:", "data:" (except data:image/...)
     and "file:" addresses in link and picture fields
   - invisible control characters (null bytes and the like)

   Ordinary text is left alone: "I <3 this", "a < b", "5 > 3",
   quotes, accents and emoji are kept exactly as typed.

   Passwords, codes, tokens and keys are never touched, so a
   password with < or > in it keeps working.
========================================================= */

/* Fields that must reach the code exactly as typed. */
const SKIP_KEY =
    /pass(word)?|otp|token|secret|hash|signature|salt|cookie|api_?key|private_?key|totp|captcha|(^|_)code$|Code$|^code/i;

/* Fields that hold a link or a picture address. */
const URL_KEY =
    /url|link|website|href|facebook|instagram|tiktok|twitter|linkedin|youtube|^x$|whatsapp|image|images|photo|logo|avatar|banner|icon|favicon|thumbnail|picture/i;

/* Tables whose text is kept raw on purpose:
   logs keep attack attempts as evidence (the admin pages show them as text),
   Setting holds JSON written by the server itself. */
const RAW_MODELS = new Set([
    "AuditLog",
    "LoginHistory",
    "SecurityAlert",
    "Setting",
    "BlockedIp"
]);

const DANGEROUS_BLOCK =
    /<(script|style|iframe|frame|frameset|object|embed|applet|template|noscript|xml|svg|math)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;

/* A tag: "<" then a letter, "/", "!" or "?", up to ">" (or the end of the text when never closed). */
const HTML_TAG =
    /<[a-zA-Z!?\/][^<>]*(>|$)/g;

/* "KAD Marketplace <no-reply@kadmarket.com>" is a sender address, not a tag: keep it. */
const EMAIL_IN_BRACKETS = /^<[^\s<>@"'=]+@[^\s<>@"'=]+\.[a-z]{2,}>$/i;
const keepEmailAddress = (match) => (EMAIL_IN_BRACKETS.test(match) ? match : "");

const BAD_SCHEME =
    /^\s*(javascript|vbscript|livescript|file|data(?!:image\/(png|jpe?g|gif|webp);))\s*:/i;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const MAX_DEPTH = 12;

/**
 * Clean one string.
 * Returns the cleaned value; stats.changed becomes true when something was removed.
 */
function cleanString(value, key = "", stats = null) {
    if (typeof value !== "string" || value === "") {
        return value;
    }

    if (key && SKIP_KEY.test(key)) {
        return value;
    }

    let out = value.replace(CONTROL_CHARS, "");

    if (out.includes("<")) {
        let previous;
        /* Repeat so nested tricks like <scr<script>ipt> cannot survive. */
        do {
            previous = out;
            out = out.replace(DANGEROUS_BLOCK, "").replace(HTML_TAG, keepEmailAddress);
        } while (out !== previous && out.includes("<"));
    }

    if (key && URL_KEY.test(key)) {
        /* Strip invisible characters browsers ignore inside schemes ("java\tscript:"). */
        const compact = out.replace(/[\s​-‍﻿]+/g, "");
        if (BAD_SCHEME.test(compact)) {
            out = "";
        }
    }

    if (stats && out !== value) {
        stats.changed = true;
        if (stats.fields.length < 10) stats.fields.push(key || "(value)");
    }

    return out;
}

/**
 * Clean strings inside objects and arrays (in place for objects, returns the result).
 * Keys of an array inherit the parent key, so "images": ["javascript:..."] is checked as a link.
 */
function cleanDeep(value, key = "", stats = null, depth = 0) {
    if (depth > MAX_DEPTH || value === null || value === undefined) {
        return value;
    }

    if (typeof value === "string") {
        return cleanString(value, key, stats);
    }

    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i += 1) {
            value[i] = cleanDeep(value[i], key, stats, depth + 1);
        }
        return value;
    }

    if (typeof value === "object") {
        /* Leave Buffers, Dates and uploaded file objects alone. */
        if (Buffer.isBuffer(value) || value instanceof Date) {
            return value;
        }
        for (const childKey of Object.keys(value)) {
            if (childKey === "__proto__" || childKey === "constructor" || childKey === "prototype") {
                delete value[childKey];
                continue;
            }
            if (SKIP_KEY.test(childKey)) continue;
            value[childKey] = cleanDeep(value[childKey], childKey, stats, depth + 1);
        }
        return value;
    }

    return value;
}

function clientIp(req) {
    return req.ip || req.socket?.remoteAddress || "unknown";
}

/* =========================================================
   1. EXPRESS MIDDLEWARE
========================================================= */

function requestCleaner(req, res, next) {
    try {
        const stats = { changed: false, fields: [] };

        if (req.body && typeof req.body === "object") {
            cleanDeep(req.body, "", stats);
        }

        /* Express 5 builds req.query fresh on every read, so the cleaned copy is pinned. */
        const query = req.query;
        if (query && typeof query === "object" && Object.keys(query).length) {
            const cleaned = cleanDeep({ ...query }, "", stats);
            Object.defineProperty(req, "query", {
                value: cleaned,
                writable: true,
                configurable: true,
                enumerable: true
            });
        }

        if (stats.changed) {
            console.warn(
                `[INPUT SAFETY] Removed HTML/script from ${req.method} ${req.path} ` +
                `(fields: ${stats.fields.join(", ")}) ip=${clientIp(req)}`
            );
        }
    } catch (error) {
        console.error("[INPUT SAFETY] request clean failed:", error.message);
    }

    next();
}

/* =========================================================
   2. SEQUELIZE HOOKS (last line of defence before the database)
========================================================= */

const TEXT_TYPES = new Set(["STRING", "TEXT", "CHAR", "CITEXT"]);

function columnKind(model, field) {
    const attribute = model?.rawAttributes?.[field];
    const typeKey = attribute?.type?.key || attribute?.type?.constructor?.key;
    if (!typeKey) return null;
    if (TEXT_TYPES.has(typeKey)) return "text";
    if (typeKey === "JSON" || typeKey === "JSONB") return "json";
    return null;
}

/* Plain objects/arrays only: Sequelize literals, fn() and Buffers are left as they are. */
function isPlainData(value) {
    if (!value || typeof value !== "object") return false;
    if (Array.isArray(value)) return true;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

function cleanValues(model, values, fields) {
    if (!model || RAW_MODELS.has(model.name) || !values) return false;
    const stats = { changed: false, fields: [] };

    for (const field of fields) {
        const kind = columnKind(model, field);
        if (!kind || SKIP_KEY.test(field)) continue;
        const current = values[field];
        if (current === null || current === undefined) continue;

        if (kind === "text" && typeof current === "string") {
            values[field] = cleanString(current, field, stats);
        } else if (kind === "json" && isPlainData(current)) {
            /* Work on a copy so Sequelize sees the change. */
            values[field] = cleanDeep(JSON.parse(JSON.stringify(current)), field, stats);
        } else if (kind === "json" && typeof current === "string") {
            values[field] = cleanString(current, field, stats);
        }
    }

    if (stats.changed) {
        console.warn(`[INPUT SAFETY] Removed HTML/script before saving ${model.name} (${stats.fields.join(", ")})`);
    }
    return stats.changed;
}

function cleanInstance(instance) {
    const model = instance?.constructor;
    if (!model || RAW_MODELS.has(model.name)) return;
    const changed = instance.isNewRecord
        ? Object.keys(instance.dataValues || {})
        : (instance.changed() || []);
    if (!changed.length) return;

    const values = {};
    for (const field of changed) values[field] = instance.getDataValue(field);
    if (cleanValues(model, values, changed)) {
        for (const field of changed) {
            if (values[field] !== instance.getDataValue(field)) {
                instance.setDataValue(field, values[field]);
                instance.changed(field, true);
            }
        }
    }
}

let installed = false;

function installModelGuards(sequelize) {
    if (installed || !sequelize?.addHook) return;
    installed = true;

    /* create(), save() and instance.update() */
    sequelize.addHook("beforeSave", "inputSafety", (instance) => cleanInstance(instance));

    /* bulkCreate() */
    sequelize.addHook("beforeBulkCreate", "inputSafety", (instances) => {
        for (const instance of instances || []) cleanInstance(instance);
    });

    /* Model.update({ ... }, { where }) */
    sequelize.addHook("beforeBulkUpdate", "inputSafety", (options) => {
        const model = options?.model;
        const values = options?.attributes;
        if (!model || !values) return;
        cleanValues(model, values, Object.keys(values));
    });
}

/* =========================================================
   3. SCAN SAVED DATA (scripts/security-tool.js scan-text [fix])
   Finds rows saved before this guard existed that still hold
   HTML or script code, and cleans them when fix is true.
========================================================= */

async function scanDatabase(sequelize, { fix = false, log = console.log } = {}) {
    const report = [];

    for (const model of Object.values(sequelize.models)) {
        if (RAW_MODELS.has(model.name)) continue;
        const pk = model.primaryKeyAttribute;
        if (!pk) continue;
        const fields = Object.keys(model.rawAttributes)
            .filter((field) => columnKind(model, field) && !SKIP_KEY.test(field));
        if (!fields.length) continue;

        let lastId = 0;
        let found = 0;
        const { Op } = require("sequelize");

        for (;;) {
            let rows;
            try {
                rows = await model.findAll({
                    attributes: [pk, ...fields],
                    where: { [pk]: { [Op.gt]: lastId } },
                    order: [[pk, "ASC"]],
                    limit: 500,
                    raw: true
                });
            } catch (error) {
                log(`  ${model.name}: skipped (${error.message})`);
                break;
            }
            if (!rows.length) break;

            for (const row of rows) {
                lastId = row[pk];
                const values = {};
                for (const field of fields) values[field] = row[field];
                const before = JSON.stringify(values);
                cleanValues(model, values, fields);
                if (JSON.stringify(values) === before) continue;

                found += 1;
                const changed = {};
                for (const field of fields) {
                    if (JSON.stringify(values[field]) !== JSON.stringify(row[field])) changed[field] = values[field];
                }
                log(`  ${model.name} #${row[pk]}: ${Object.keys(changed).join(", ")}`);
                if (fix) {
                    await model.update(changed, { where: { [pk]: row[pk] }, hooks: false, silent: true });
                }
            }
            if (typeof lastId !== "number") break; /* non-numeric keys: one batch only */
        }

        if (found) report.push({ model: model.name, rows: found });
    }

    return report;
}

module.exports = {
    scanDatabase,
    cleanString,
    cleanDeep,
    requestCleaner,
    installModelGuards
};
