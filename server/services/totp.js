/* =========================================================
   AUTHENTICATOR APP CODES (TOTP, RFC 6238)
   Works with Google Authenticator, Microsoft Authenticator,
   Authy, 2FAS ... 6 digits, 30 seconds, SHA-1.
   The secret is stored encrypted (AES-256-GCM, key from
   TOTP_KEY or JWT_SECRET) and every code works only once.
========================================================= */
const crypto = require("crypto");

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP = 30;
const ISSUER = "KAD Marketplace";

const base32Encode = (buffer) => {
    let bits = 0;
    let value = 0;
    let out = "";
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            out += ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
    return out;
};

const base32Decode = (text) => {
    const clean = String(text || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    let bits = 0;
    let value = 0;
    const out = [];
    for (const char of clean) {
        value = (value << 5) | ALPHABET.indexOf(char);
        bits += 5;
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    return Buffer.from(out);
};

const key = () =>
    crypto.createHash("sha256").update(`totp:${process.env.TOTP_KEY || process.env.JWT_SECRET || ""}`).digest();

const encrypt = (secret) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
    const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${data.toString("base64")}`;
};

const decrypt = (stored) => {
    const [version, iv, tag, data] = String(stored || "").split(":");
    if (version !== "v1" || !iv || !tag || !data) return null;
    try {
        const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
        decipher.setAuthTag(Buffer.from(tag, "base64"));
        return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
    } catch {
        return null;
    }
};

const codeAt = (secret, counter) => {
    const buffer = Buffer.alloc(8);
    buffer.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac("sha1", base32Decode(secret)).update(buffer).digest();
    const offset = hmac[hmac.length - 1] & 15;
    const number = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1000000;
    return String(number).padStart(6, "0");
};

const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP);

/*
 * Checks a code against the current 30-second window and one window
 * either side (phone clocks drift). Returns the matching step, or 0.
 * A step at or before lastStep was already used and is refused.
 */
const check = (secret, code, lastStep = 0, now = Date.now()) => {
    const clean = String(code || "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(clean) || !secret) return 0;
    const step = currentStep(now);
    for (const candidate of [step, step - 1, step + 1]) {
        if (candidate <= Number(lastStep || 0)) continue;
        const expected = codeAt(secret, candidate);
        if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return candidate;
    }
    return 0;
};

const newSecret = () => base32Encode(crypto.randomBytes(20));

const otpauthUrl = (secret, accountName) =>
    `otpauth://totp/${encodeURIComponent(`${ISSUER}:${accountName}`)}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=${STEP}`;

/* verify a sign-in code for a user row (needs totpSecret, totpLastStep) and burn it */
async function verifyUser(user, code) {
    const secret = decrypt(user.totpSecret);
    const step = check(secret, code, user.totpLastStep);
    if (!step) return false;
    user.totpLastStep = step;
    await user.save();
    return true;
}

module.exports = { newSecret, otpauthUrl, encrypt, decrypt, check, codeAt, currentStep, verifyUser, base32Decode };
