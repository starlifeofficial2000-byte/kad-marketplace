/* =========================================================
   SITE RULES FROM ADMIN SETTINGS
   One place that reads the admin Settings page values the
   website enforces, with safe defaults when a value is unset.
========================================================= */

const { getMarketplaceSettings } = require("./marketplaceSettingsService");

const bool = (value, fallback) => {
    if (value === true || value === false) return value;
    if (value === "true") return true;
    if (value === "false") return false;
    return fallback;
};

const num = (value, fallback) => {
    const number = Number(value);
    return value === "" || value === null || value === undefined || !Number.isFinite(number)
        ? fallback
        : number;
};

async function getSiteRules() {
    let settings = {};

    try {
        settings = (await getMarketplaceSettings()) || {};
    } catch (error) {
        console.error("SITE RULES LOAD ERROR:", error.message);
    }

    const config = settings.configuration || {};
    const marketplace = config.marketplace || {};
    const payment = config.payment || {};
    const security = config.security || {};
    const notifications = config.notifications || {};

    return {
        marketplace: {
            allowProductPosting: bool(marketplace.allowProductPosting, true),
            maxProductImages: Math.min(20, Math.max(1, num(marketplace.maxProductImages, 5))),
            maxProductPrice: num(marketplace.maxProductPrice, 0),
            maxProductsPerUser: num(marketplace.maxProductsPerUser, 0),
            allowGuestBrowsing: bool(marketplace.allowGuestBrowsing, true),
            allowProductReviews: bool(marketplace.allowProductReviews, true),
            allowSellerReviews: bool(marketplace.allowSellerReviews, true)
        },
        payment: {
            enabled: bool(payment.enabled, true),
            mobileMoneyEnabled: bool(payment.mobileMoneyEnabled, true),
            cardEnabled: bool(payment.cardEnabled, true),
            bankTransferEnabled: bool(payment.bankTransferEnabled, true),
            minimumTransaction: num(payment.minimumTransaction, 0),
            maximumTransaction: num(payment.maximumTransaction, 0)
        },
        security: {
            requireStrongPasswords: bool(security.requireStrongPasswords, false),
            minimumPasswordLength: Math.max(6, num(security.minimumPasswordLength, 8)),
            requireUppercasePassword: bool(security.requireUppercasePassword, false),
            requireLowercasePassword: bool(security.requireLowercasePassword, false),
            requireNumberPassword: bool(security.requireNumberPassword, false),
            requireSpecialCharacter: bool(security.requireSpecialCharacter, false),
            auditLogging: bool(security.auditLogging, true)
        },
        notifications: {
            welcomeEmail: bool(notifications.welcomeEmail, true)
        }
    };
}

/* Paystack payment channels allowed by the Payments settings.
   With every method on, nothing is sent so Paystack offers all the
   channels switched on in the Paystack dashboard (as before). */
function paystackChannels(rules) {
    const p = rules.payment;
    if (p.cardEnabled && p.mobileMoneyEnabled && p.bankTransferEnabled) {
        return undefined;
    }
    const channels = [];
    if (rules.payment.cardEnabled) channels.push("card");
    if (rules.payment.mobileMoneyEnabled) channels.push("mobile_money");
    if (rules.payment.bankTransferEnabled) channels.push("bank", "bank_transfer");
    return channels;
}

/* Returns an error message when a payment is not allowed, otherwise null. */
function checkPayment(rules, amount) {
    if (!rules.payment.enabled) {
        return "Online payments are switched off at the moment. Please try again later.";
    }
    const channels = paystackChannels(rules);
    if (channels && channels.length === 0) {
        return "No payment method is available at the moment. Please try again later.";
    }
    const value = Number(amount || 0);
    if (value > 0 && rules.payment.minimumTransaction > 0 && value < rules.payment.minimumTransaction) {
        return `The minimum payment is GH₵ ${rules.payment.minimumTransaction}.`;
    }
    if (rules.payment.maximumTransaction > 0 && value > rules.payment.maximumTransaction) {
        return `The maximum payment is GH₵ ${rules.payment.maximumTransaction}.`;
    }
    return null;
}

/* Returns an error message when a password breaks the Security settings, otherwise null. */
function checkPassword(rules, password) {
    const value = String(password || "");
    const s = rules.security;

    if (value.length < s.minimumPasswordLength) {
        return `Password must be at least ${s.minimumPasswordLength} characters.`;
    }

    /* "Strong password" means at least one letter and one number. */
    if (s.requireStrongPasswords && !(/[A-Za-z]/.test(value) && /[0-9]/.test(value))) {
        return "Password must include both letters and numbers.";
    }
    if (s.requireUppercasePassword && !/[A-Z]/.test(value)) {
        return "Password must include an uppercase letter.";
    }
    if (s.requireLowercasePassword && !/[a-z]/.test(value)) {
        return "Password must include a lowercase letter.";
    }
    if (s.requireNumberPassword && !/[0-9]/.test(value)) {
        return "Password must include a number.";
    }
    if (s.requireSpecialCharacter && !/[^A-Za-z0-9]/.test(value)) {
        return "Password must include a special character, for example ! or @.";
    }

    return null;
}

module.exports = {
    getSiteRules,
    paystackChannels,
    checkPayment,
    checkPassword
};
