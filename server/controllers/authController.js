const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const {
    User,
    Role,
    Permission,
    LoginHistory,
    SecurityAlert,
    Setting,
    AuditLog
} = require("../models");

const {
    sendEmail
} = require("../services/emailService");
const {
    getMarketplaceSettings,
    getSetting,
    toBoolean
} = require("../services/marketplaceSettingsService");

const crypto = require("crypto");

const {
    recordFailure,
    clearFailures,
    failureMessage,
    audit,
    clientIp
} = require("../services/securityGuard");

const {
    getSecurityRules
} = require("../services/securityRules");

const superAdmin = require("../services/superAdmin");
const totp = require("../services/totp");
/* stored in twoFactorCode while an authenticator sign-in waits for its code */
const TOTP_MARKER = "authenticator-app";

/* wrong login/reset codes allowed per code before it is cancelled */
const MAX_CODE_ATTEMPTS = 5;

/* email verification link lifetime */
const EMAIL_VERIFY_HOURS = 24;

const SITE_URL = String(
    process.env.SITE_URL || process.env.FRONTEND_URL || "https://kadmarket.com"
).trim().replace(/\/+$/, "");

const hashToken = (token) =>
    crypto.createHash("sha256").update(String(token)).digest("hex");

/* last 9 digits: 024 123 4567, +233 24 123 4567 and 233241234567 are the same number */
const phoneKeyOf = (phone) => {
    const digits = String(phone || "").replace(/\D/g, "");
    return digits.length >= 9 ? digits.slice(-9) : null;
};

const escapeHtml = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* sends the "confirm your email" link; returns true when sent */
const sendVerificationEmail = async (user, token) => {
    const link = `${SITE_URL}/verify-email?token=${encodeURIComponent(token)}`;
    const name = escapeHtml(user.name || "there");
    await sendEmail(
        user.email,
        "Confirm your KAD Marketplace email",
        `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:30px;background:#f7f9fc">
            <div style="background:#ffffff;padding:30px;border-radius:12px;border:1px solid #e5e7eb">
                <h2 style="margin-top:0;color:#0562be">KAD Marketplace</h2>
                <p>Hello ${name},</p>
                <p>Thanks for creating an account. Please confirm your email address to finish signing up.</p>
                <p style="text-align:center;margin:30px 0">
                    <a href="${link}" style="background:#0562be;color:#ffffff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold">Confirm my email</a>
                </p>
                <p style="font-size:13px;color:#6b7280">Or open this link: <br><a href="${link}">${link}</a></p>
                <p style="font-size:13px;color:#6b7280">The link works for ${EMAIL_VERIFY_HOURS} hours. If you did not create this account, ignore this email.</p>
            </div>
        </div>`,
        `Confirm your KAD Marketplace email: ${link}`
    );
    return true;
};

const newVerifyToken = () => crypto.randomBytes(32).toString("hex");


/* =========================================================
   CONFIGURATION
========================================================= */

const OTP_EXPIRY_MINUTES = 5;
const RESET_OTP_EXPIRY_MINUTES = 10;

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_TIME_MINUTES = 30;

/* =========================================================
   SECURITY CONFIGURATION
========================================================= */

const getSecurityConfiguration = async () => {

    try {

        const marketplaceSettings =
            await getMarketplaceSettings();

        const security =
            marketplaceSettings?.configuration?.security || {};

        return {

            maxFailedLoginAttempts: Math.max(
                1,
                Number(
                    security.maxFailedLoginAttempts
                ) || 5
            ),

            accountLockDuration: Math.max(
                1,
                Number(
                    security.accountLockDuration
                ) || 30
            ),

            sessionTimeout: Math.max(
                5,
                Number(
                    security.sessionTimeout
                ) || 120
            ),

            twoFactorEnabled:
                security.twoFactorEnabled === true,

            requireAdminTwoFactor:
                security.requireAdminTwoFactor !== false,

            securityAlerts:
                security.securityAlerts !== false,

            securityAlertFailedLogin:
                security.securityAlertFailedLogin !== false,

            securityAlertAccountLock:
                security.securityAlertAccountLock !== false,

            securityAlertAdminLogin:
                security.securityAlertAdminLogin !== false
        };

    } catch (error) {

        console.error(
            "SECURITY CONFIGURATION ERROR:",
            error.message
        );

        return {

            maxFailedLoginAttempts: 5,
            accountLockDuration: 30,
            sessionTimeout: 120,

            twoFactorEnabled: false,
            requireAdminTwoFactor: true,

            securityAlerts: true,
            securityAlertFailedLogin: true,
            securityAlertAccountLock: true,
            securityAlertAdminLogin: true
        };
    }
};
/* =========================================================
   ADMINISTRATIVE PERMISSIONS

   Users with administrative permissions or an admin role
   are required to complete 2FA.
========================================================= */

const ADMIN_PERMISSIONS = [
    "manage_users",
    "manage_roles",
    "manage_permissions",

    "manage_products",
    "approve_products",
    "reject_products",
    "delete_products",

    "manage_subscriptions",
    "manage_payments",

    "manage_promotions",

    "manage_reports",

    "manage_settings",

    "view_analytics",

    "view_security_alerts",
    "manage_security",

    "view_audit_logs",

    "admin_access",
    "super_admin"
];


/* =========================================================
   GENERATE OTP
========================================================= */

const generateOTP = () => {
    /* cryptographically secure 6-digit code */
    return String(
        crypto.randomInt(100000, 1000000)
    );
};


/* =========================================================
   GENERATE JWT TOKEN
========================================================= */

const generateToken = (user) => {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured.");
    }

    return jwt.sign(
        {
            id: user.id,
            email: user.email,
            tv: Number(user.tokenVersion) || 0
        },
        process.env.JWT_SECRET,
        {
            expiresIn: "7d"
        }
    );
};


/* =========================================================
   FIND USER WITH ROLES AND PERMISSIONS
========================================================= */

const findUserWithAccess = async (email) => {
    return await User.findOne({
        where: {
            email
        },

        include: [
            {
                model: Role,
                as: "roles",

                through: {
                    attributes: []
                },

                include: [
                    {
                        model: Permission,
                        as: "permissions",

                        through: {
                            attributes: []
                        }
                    }
                ]
            }
        ]
    });
};


/* =========================================================
   GET USER ACCESS
========================================================= */

const getUserAccess = (user) => {
    const roles = [];
    const permissions = [];

    if (
        user &&
        Array.isArray(user.roles)
    ) {
        user.roles.forEach((role) => {

            if (role && role.name) {
                roles.push(role.name);
            }

            if (
                role &&
                Array.isArray(role.permissions)
            ) {
                role.permissions.forEach(
                    (permission) => {

                        if (
                            permission &&
                            permission.name &&
                            !permissions.includes(
                                permission.name
                            )
                        ) {
                            permissions.push(
                                permission.name
                            );
                        }
                    }
                );
            }
        });
    }

    return {
        roles,
        permissions
    };
};


/* =========================================================
   CHECK ADMINISTRATIVE ACCESS / 2FA
========================================================= */

const requiresTwoFactorAuthentication = (user) => {

    const {
        roles,
        permissions
    } = getUserAccess(user);

    const normalizedPermissions =
        permissions.map(
            (permission) =>
                String(permission)
                    .trim()
                    .toLowerCase()
        );

    const normalizedAdminPermissions =
        ADMIN_PERMISSIONS.map(
            (permission) =>
                permission
                    .trim()
                    .toLowerCase()
        );

    const hasAdminPermission =
        normalizedPermissions.some(
            (permission) =>
                normalizedAdminPermissions.includes(
                    permission
                )
        );

    const normalizedRoles =
        roles.map(
            (role) =>
                String(role)
                    .trim()
                    .toLowerCase()
        );

    const hasAdminRole =
        normalizedRoles.some(
            (role) =>
                role === "admin" ||
                role === "super admin" ||
                role === "super_admin"
        );

    return (
        hasAdminPermission ||
        hasAdminRole
    );
};


/* =========================================================
   FORMAT USER RESPONSE
========================================================= */

const formatUserResponse = (user) => {

    const {
        roles,
        permissions
    } = getUserAccess(user);

    return {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        profileImage: user.profileImage,
        role: user.role,
        status: user.status,

        roles,
        permissions,

        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified
    };
};


/* =========================================================
   SAVE LOGIN HISTORY
========================================================= */

const saveLoginHistory = async ({
    userId,
    req,
    success
}) => {

    try {

        if (!LoginHistory) {
            return;
        }

        await LoginHistory.create({
            userId,

            ipAddress:
                req.ip ||
                req.headers["x-forwarded-for"] ||
                "Unknown",

            userAgent:
                req.headers["user-agent"] ||
                "Unknown",

            success
        });

    } catch (error) {

        console.error(
            "LOGIN HISTORY ERROR:",
            error.message
        );
    }
};


/* =========================================================
   CREATE SECURITY ALERT
========================================================= */

const createAlert = async ({
    userId,
    title,
    description,
    riskLevel = "Low"
}) => {

    try {

        if (!SecurityAlert) {
            return;
        }

        await SecurityAlert.create({
            userId,
            title,
            description,
            riskLevel
        });

    } catch (error) {

        console.error(
            "SECURITY ALERT ERROR:",
            error.message
        );
    }
};

/* =========================================================
   REGISTER USER
========================================================= */

exports.register = async (req, res) => {

    try {

        const {
            name,
            username,
            email,
            phone,
            ghanaCard,
            region,
            city,
            address,
            password
        } = req.body;
        const registrationName = String(name || username || '').trim();


        /* ==========================================
   CENTRALIZED REGISTRATION SETTINGS
========================================== */

const marketplaceSettings =
    await getMarketplaceSettings();

const emailConfig =
    marketplaceSettings
        ?.configuration
        ?.email || {};


/* ==========================================
   NEW USER REGISTRATION
========================================== */

const registrationSetting =
    marketplaceSettings?.registration_enabled;

const registrationEnabled =
    registrationSetting === true ||
    registrationSetting === "true" ||
    registrationSetting === 1 ||
    registrationSetting === "1";


/* ==========================================
   REGISTRATION EMAIL
========================================== */

const registrationEmailEnabled =
    emailConfig.registrationEmail !== false;


/* ==========================================
   BLOCK NEW REGISTRATION
========================================== */

if (!registrationEnabled) {

    return res.status(403).json({

        success: false,

        message:
            "New user registration is currently disabled."

    });

}


        /* ==========================================
           GET PASSWORD SETTINGS
        ========================================== */

        let minimumPasswordLength = 8;


        try {

            const passwordSetting =
                await Setting.findOne({

                    where: {

                        settingKey:
                            "minimum_password_length"

                    }

                });


            if (
                passwordSetting &&
                passwordSetting.settingValue
            ) {

                const configuredLength =
                    Number(
                        passwordSetting.settingValue
                    );


                if (
                    Number.isFinite(
                        configuredLength
                    ) &&
                    configuredLength >= 6
                ) {

                    minimumPasswordLength =
                        configuredLength;

                }

            }


        } catch (settingError) {

            console.error(
                "PASSWORD SETTING ERROR:",
                settingError.message
            );

            /*
             * Do not stop registration simply because
             * the legacy password setting cannot be read.
             */

        }


        /* ==========================================
           VALIDATE REQUIRED FIELDS
        ========================================== */

        if (
            !registrationName ||
            !email ||
            !password
        ) {

            return res.status(400).json({

                success: false,

                message:
                    "Please fill in all required fields."

            });

        }


        /* ==========================================
           VALIDATE PASSWORD LENGTH
        ========================================== */

        /*
         * Password rules from Settings > Security
         * (length, strong password, upper/lower/number/special).
         * The older "minimum_password_length" value still applies
         * when it is stricter.
         */
        {
            const { getSiteRules, checkPassword } = require("../services/siteRules");
            const passwordRules = await getSiteRules();
            passwordRules.security.minimumPasswordLength = Math.max(
                passwordRules.security.minimumPasswordLength,
                minimumPasswordLength
            );
            /* a confirmed sign-up was already checked when it started */
            const passwordProblem = req._signupConfirmed
                ? null
                : checkPassword(passwordRules, password);
            if (passwordProblem) {
                return res.status(400).json({
                    success: false,
                    message: passwordProblem
                });
            }
        }


        /* ==========================================
           NORMALIZE INPUT
        ========================================== */

        const normalizedName =
            registrationName;


        const normalizedEmail =
            String(email)
                .trim()
                .toLowerCase();


        const normalizedPhone =
            phone
                ? String(phone).trim()
                : null;


        const normalizedGhanaCard =
            ghanaCard ? String(ghanaCard).trim().toUpperCase() : null;


        const normalizedRegion =
            region ? String(region).trim() : null;


        const normalizedCity =
            city ? String(city).trim() : null;


        const normalizedAddress =
            address
                ? String(address).trim()
                : null;


        /* ==========================================
           CHECK EXISTING EMAIL
        ========================================== */

        const existingUser =
            await User.findOne({

                where: {

                    email:
                        normalizedEmail

                }

            });


        if (existingUser) {

            return res.status(400).json({

                success: false,

                message:
                    "An account with this email already exists."

            });

        }


        /* ==========================================
           CHECK GHANA CARD
        ========================================== */

        const existingGhanaCard = normalizedGhanaCard
            ? await User.findOne({ where: { ghanaCard: normalizedGhanaCard } })
            : null;


        if (existingGhanaCard) {

            return res.status(400).json({

                success: false,

                message:
                    "This Ghana Card is already registered."

            });

        }


        /* ==========================================
           ONE ACCOUNT PER PHONE NUMBER / NETWORK
        ========================================== */

        const securityRules =
            await getSecurityRules();

        const registrationIp =
            clientIp(req) || null;

        const phoneKey =
            phoneKeyOf(normalizedPhone);

        if (normalizedPhone && !phoneKey) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid phone number."
            });
        }

        if (
            securityRules.oneAccountPerPhone &&
            phoneKey
        ) {
            const { Op } = require("sequelize");
            const samePhone =
                await User.findOne({
                    where: {
                        [Op.or]: [
                            { phoneKey },
                            { phone: { [Op.like]: `%${phoneKey}` } }
                        ]
                    },
                    attributes: ["id"]
                });

            if (samePhone) {
                return res.status(400).json({
                    success: false,
                    code: "PHONE_IN_USE",
                    message: "An account with this phone number already exists. Only one account is allowed per phone number."
                });
            }
        }

        if (
            securityRules.oneAccountPerIp &&
            registrationIp
        ) {
            const sameNetwork =
                await User.findOne({
                    where: { registrationIp },
                    attributes: ["id"]
                }) ||
                (AuditLog
                    ? await AuditLog.findOne({
                        where: {
                            action: "USER_REGISTERED",
                            ipAddress: registrationIp
                        },
                        attributes: ["id"]
                    })
                    : null);

            if (sameNetwork) {
                return res.status(400).json({
                    success: false,
                    code: "IP_HAS_ACCOUNT",
                    message: "An account has already been created from this internet connection. Only one account is allowed per network. Please sign in to your existing account."
                });
            }
        }

        /* ==========================================
           HASH PASSWORD
        ========================================== */

        const hashedPassword =
            req._pendingPasswordHash ||
            await bcrypt.hash(
                String(password),
                10
            );

        /* ==========================================
           EMAIL CODE FIRST
           The account is only created after the
           6-digit code sent to this email is confirmed
           (POST /api/auth/register/verify).
        ========================================== */

        if (
            securityRules.requireEmailVerification &&
            !req._signupConfirmed
        ) {
            return startPendingRegistration(req, res, {
                name: normalizedName,
                email: normalizedEmail,
                phone: normalizedPhone,
                ghanaCard: normalizedGhanaCard,
                region: normalizedRegion,
                city: normalizedCity,
                address: normalizedAddress,
                passwordHash: hashedPassword
            });
        }

        

        /* ==========================================
           CREATE USER
        ========================================== */

        const user =
            await User.create({

                name:
                    normalizedName,

                email:
                    normalizedEmail,

                phone:
                    normalizedPhone,

                ghanaCard:
                    normalizedGhanaCard,

                region:
                    normalizedRegion,

                city:
                    normalizedCity,

                address:
                    normalizedAddress,

                password:
                    hashedPassword,
                role:
                    "user",
                status:
                    "active",
                /* confirmed by the emailed code */
                emailVerified:
                    Boolean(req._signupConfirmed),
                emailVerifyToken:
                    null,
                emailVerifyExpires:
                    null,
                registrationIp,
                phoneKey
            });


        /* ==========================================
           CREATE AUDIT LOG
        ========================================== */

        try {

            if (AuditLog) {

                await AuditLog.create({

                    adminId:
                        user.id,

                    action:
                        "USER_REGISTERED",

                    entity:
                        "User",

                    entityId:
                        user.id,

                    description:
                        `New user registered: ${user.email}`,
                    ipAddress:
                        registrationIp || "Unknown"
                });

            }

        } catch (auditError) {

            console.error(
                "AUDIT LOG ERROR:",
                auditError.message
            );

        }


        /* ==========================================
           SEND WELCOME EMAIL
        ========================================== */

        try {

            /*
             * Read the registration email setting.
             *
             * If the setting is missing, default to true.
             */

            const registrationEmailEnabled =
                toBoolean(
                    await getSetting(
                        "registrationEmail",
                        true
                    ),
                    true
                );


            if (registrationEmailEnabled) {
                const marketplaceSettings =
                    await getMarketplaceSettings();


                const marketplaceName =
                    marketplaceSettings?.marketplace_name ||
                    marketplaceSettings?.marketplaceName ||
                    "KAD Marketplace";


                const supportEmail =
                    marketplaceSettings?.support_email ||
                    "";


                const supportPhone =
                    marketplaceSettings?.support_phone ||
                    "";


                const html = `

                    <!DOCTYPE html>

                    <html>

                    <head>

                        <meta
                            charset="UTF-8"
                        />

                        <meta
                            name="viewport"
                            content="width=device-width, initial-scale=1.0"
                        />

                        <title>
                            Welcome to ${marketplaceName}
                        </title>

                    </head>


                    <body
                        style="
                            margin:0;
                            padding:0;
                            background:#f4f7fb;
                            font-family:Arial,Helvetica,sans-serif;
                            color:#1f2937;
                        "
                    >

                        <div
                            style="
                                max-width:600px;
                                margin:40px auto;
                                background:#ffffff;
                                border-radius:14px;
                                overflow:hidden;
                                box-shadow:0 4px 20px rgba(0,0,0,0.08);
                            "
                        >

                            <!-- HEADER -->

                            <div
                                style="
                                    background:#0562be;
                                    padding:30px;
                                    text-align:center;
                                "
                            >

                                <h1
                                    style="
                                        margin:0;
                                        color:#ffffff;
                                        font-size:28px;
                                    "
                                >
                                    ${marketplaceName}
                                </h1>

                            </div>


                            <!-- CONTENT -->

                            <div
                                style="
                                    padding:35px 30px;
                                "
                            >

                                <h2
                                    style="
                                        margin-top:0;
                                        color:#111827;
                                    "
                                >
                                    Welcome, ${normalizedName}!
                                </h2>


                                <p
                                    style="
                                        font-size:16px;
                                        line-height:1.7;
                                    "
                                >
                                    Thank you for creating an account
                                    with ${marketplaceName}.
                                </p>


                                <p
                                    style="
                                        font-size:16px;
                                        line-height:1.7;
                                    "
                                >
                                    Your account has been successfully
                                    created and you can now log in to
                                    start using the marketplace.
                                </p>


                                <div
                                    style="
                                        margin:25px 0;
                                        padding:20px;
                                        background:#f3f7fc;
                                        border-radius:10px;
                                    "
                                >

                                    <p
                                        style="
                                            margin:0 0 10px;
                                        "
                                    >
                                        <strong>
                                            Account Email:
                                        </strong>
                                    </p>

                                    <p
                                        style="
                                            margin:0;
                                        "
                                    >
                                        ${normalizedEmail}
                                    </p>

                                </div>


                                <p
                                    style="
                                        font-size:15px;
                                        line-height:1.7;
                                    "
                                >
                                    Please keep your account credentials
                                    secure and do not share your password
                                    with anyone.
                                </p>


                                <p
                                    style="
                                        margin-top:30px;
                                        font-size:15px;
                                    "
                                >
                                    Welcome to ${marketplaceName}.
                                </p>


                                <p
                                    style="
                                        margin-bottom:0;
                                        font-size:15px;
                                    "
                                >
                                    Regards,<br />

                                    <strong>
                                        ${marketplaceName}
                                    </strong>
                                </p>


                            </div>


                            <!-- FOOTER -->

                            <div
                                style="
                                    padding:20px 30px;
                                    background:#f8fafc;
                                    border-top:1px solid #e5e7eb;
                                "
                            >

                                ${
                                    supportEmail
                                        ? `
                                            <p
                                                style="
                                                    margin:0 0 5px;
                                                    font-size:13px;
                                                    color:#6b7280;
                                                "
                                            >
                                                Email:
                                                ${supportEmail}
                                            </p>
                                        `
                                        : ""
                                }


                                ${
                                    supportPhone
                                        ? `
                                            <p
                                                style="
                                                    margin:0;
                                                    font-size:13px;
                                                    color:#6b7280;
                                                "
                                            >
                                                Phone:
                                                ${supportPhone}
                                            </p>
                                        `
                                        : ""
                                }


                                <p
                                    style="
                                        margin:12px 0 0;
                                        font-size:12px;
                                        color:#9ca3af;
                                    "
                                >
                                    This is an automated message from
                                    ${marketplaceName}.
                                </p>

                            </div>

                        </div>

                    </body>

                    </html>

                `;


                const text = `

Welcome to ${marketplaceName}!

Hello ${normalizedName},

Thank you for creating an account with ${marketplaceName}.

Your account has been successfully created.

Account Email:
${normalizedEmail}

Please keep your account credentials secure and do not share your password with anyone.

Regards,
${marketplaceName}

                `.trim();


                await sendEmail(

                    normalizedEmail,

                    `Welcome to ${marketplaceName}`,

                    html,

                    text

                );


                console.log(
                    `WELCOME EMAIL SENT: ${normalizedEmail}`
                );

            }


        } catch (emailError) {

            /*
             * IMPORTANT:
             *
             * Registration must NOT fail simply because
             * the email provider is temporarily unavailable.
             */

            console.error(
                "WELCOME EMAIL ERROR:",
                emailError
            );

        }


        /* ==========================================
           RESPONSE
        ========================================== */

        return res.status(201).json({
            success: true,
            requiresEmailVerification:
                false,
            message:
                req._signupConfirmed
                    ? "Your email is confirmed and your account has been created. You can now sign in."
                    : "Account created successfully. A welcome email has been sent to your email address.",
            user:
                formatUserResponse(user)
        });


    } catch (error) {

        console.error(
            "REGISTER ERROR:",
            error
        );


        return res.status(500).json({

            success: false,

            message:
                "Registration failed."

        });

    }

};

/* =========================================================
   LOGIN
========================================================= */

exports.login = async (req, res) => {

    try {

        console.log("\n========================================");
        console.log("LOGIN REQUEST");
        console.log("========================================");


        /* =================================================
           GET REQUEST DATA
        ================================================= */

        const {
            email,
            password
        } = req.body;


        /* =================================================
           VALIDATE INPUT
        ================================================= */

        if (!email || !password) {

            console.warn(
                "LOGIN VALIDATION FAILED"
            );

            return res.status(400).json({

                success: false,

                message:
                    "Email and password are required."

            });

        }


        /* =================================================
           NORMALIZE EMAIL
        ================================================= */

        const normalizedEmail =
            String(email)
                .trim()
                .toLowerCase();


        console.log(
            "LOGIN EMAIL:",
            normalizedEmail
        );


        /* =================================================
           LOAD SECURITY CONFIGURATION
        ================================================= */

        const security =
            await getSecurityConfiguration();


        /*
         * Normalize boolean settings.
         *
         * This protects against settings being returned
         * as either:
         *
         * true / false
         *
         * or:
         *
         * "true" / "false"
         */

        const toSafeBoolean = (
            value,
            defaultValue = false
        ) => {

            if (
                value === true ||
                value === "true" ||
                value === 1 ||
                value === "1"
            ) {

                return true;

            }

            if (
                value === false ||
                value === "false" ||
                value === 0 ||
                value === "0"
            ) {

                return false;

            }

            return defaultValue;

        };


        const twoFactorEnabled =
            toSafeBoolean(
                security.twoFactorEnabled,
                false
            );


        const requireAdminTwoFactor =
            toSafeBoolean(
                security.requireAdminTwoFactor,
                true
            );


        const securityAlerts =
            toSafeBoolean(
                security.securityAlerts,
                true
            );


        const securityAlertAccountLock =
            toSafeBoolean(
                security.securityAlertAccountLock,
                true
            );


        console.log(
            "LOGIN SECURITY CONFIG:",
            {
                twoFactorEnabled,
                requireAdminTwoFactor,
                maxFailedLoginAttempts:
                    security.maxFailedLoginAttempts,
                accountLockDuration:
                    security.accountLockDuration
            }
        );


        /* =================================================
           FIND USER
        ================================================= */

        const user =
            await findUserWithAccess(
                normalizedEmail
            );


        /* =================================================
           USER NOT FOUND
        ================================================= */

        if (!user) {

            console.warn(
                "LOGIN FAILED - USER NOT FOUND:",
                normalizedEmail
            );

            const failure =
                await recordFailure(
                    req,
                    "unknown email"
                );

            return res.status(failure.blocked ? 403 : 401).json({
                success: false,
                code: failure.blocked ? "IP_BLOCKED" : undefined,
                message: failureMessage(
                    "Invalid email or password.",
                    failure
                )
            });

        }


        console.log(
            "LOGIN USER FOUND:",
            {
                id:
                    user.id,

                email:
                    user.email,

                status:
                    user.status
            }
        );


        /* =================================================
           CHECK ACCOUNT STATUS
        ================================================= */

        if (
            String(user.status || "")
                .trim()
                .toLowerCase() ===
            "blocked"
        ) {

            console.warn(
                "LOGIN BLOCKED - ACCOUNT STATUS:",
                user.email
            );

            return res.status(403).json({

                success: false,

                message:
                    "Your account has been blocked. Please contact support."

            });

        }


        /* Staff and super admin accounts are never locked by wrong


           passwords: an attacker could otherwise lock the owner out.


           The attacker's address is blocked instead (3 wrong tries),


           and admin sign-ins always need the emailed code. */


        let lockExempt = false;


        try {


            lockExempt = (await superAdmin.isOwner(user.id)) || requiresTwoFactorAuthentication(user);


        } catch {


            lockExempt = false;


        }


        if (lockExempt && (user.lockUntil || user.loginAttempts)) {


            user.loginAttempts = 0;


            user.lockUntil = null;


            await user.save();


        }



        /* =================================================
           CHECK ACTIVE ACCOUNT LOCK
        ================================================= */

        if (
            user.lockUntil &&
            new Date(user.lockUntil).getTime() >
                Date.now()
        ) {

            const remainingMilliseconds =
                new Date(user.lockUntil).getTime() -
                Date.now();


            const remainingMinutes =
                Math.max(
                    1,
                    Math.ceil(
                        remainingMilliseconds /
                        60000
                    )
                );


            console.warn(
                "LOGIN BLOCKED - ACCOUNT TEMPORARILY LOCKED:",
                {
                    email:
                        user.email,

                    lockUntil:
                        user.lockUntil,

                    remainingMinutes
                }
            );


            return res.status(423).json({

                success: false,

                message:
                    `Account temporarily locked. Try again in ${remainingMinutes} minute(s).`

            });

        }


        /* =================================================
           CLEAR EXPIRED ACCOUNT LOCK
        ================================================= */

        if (
            user.lockUntil &&
            new Date(user.lockUntil).getTime() <=
                Date.now()
        ) {

            console.log(
                "LOGIN - EXPIRED ACCOUNT LOCK CLEARED:",
                user.email
            );


            user.loginAttempts =
                0;

            user.lockUntil =
                null;


            await user.save();

        }


        /* =================================================
           VERIFY PASSWORD
        ================================================= */

        let validPassword = false;


        try {

            validPassword =
                await bcrypt.compare(
                    String(password),
                    user.password
                );

        } catch (passwordError) {

            console.error(
                "LOGIN PASSWORD VERIFICATION ERROR:",
                passwordError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to verify login credentials."

            });

        }


        /* =================================================
           INVALID PASSWORD
        ================================================= */

        if (!validPassword) {

            user.loginAttempts =
                Number(
                    user.loginAttempts || 0
                ) + 1;


            const maxAttempts =
                Math.max(
                    1,
                    Number(
                        security.maxFailedLoginAttempts
                    ) || 5
                );


            const lockDuration =
                Math.max(
                    1,
                    Number(
                        security.accountLockDuration
                    ) || 30
                );


            console.warn(
                "LOGIN FAILED - INVALID PASSWORD:",
                {
                    email:
                        user.email,

                    loginAttempts:
                        user.loginAttempts,

                    maxAttempts
                }
            );


            /* =============================================
               ACCOUNT LOCK
            ============================================= */

            if (
                !lockExempt &&
                user.loginAttempts >=
                maxAttempts
            ) {

                user.lockUntil =
                    new Date(
                        Date.now() +
                        lockDuration *
                        60 *
                        1000
                    );


                console.warn(
                    "ACCOUNT LOCKED:",
                    {
                        email:
                            user.email,

                        lockUntil:
                            user.lockUntil
                    }
                );


                /* =========================================
                   SECURITY ALERT
                ========================================= */

                if (
                    securityAlerts &&
                    securityAlertAccountLock
                ) {

                    try {

                        await createAlert({

                            userId:
                                user.id,

                            title:
                                "Account Locked",

                            description:
                                `Account locked after ${maxAttempts} failed login attempts.`,

                            riskLevel:
                                "High"

                        });

                    } catch (alertError) {

                        console.error(
                            "ACCOUNT LOCK ALERT ERROR:",
                            alertError
                        );

                    }

                }

            }


            await user.save();


            /* =============================================
               SAVE FAILED LOGIN HISTORY
            ============================================= */

            try {

                await saveLoginHistory({

                    userId:
                        user.id,

                    req,

                    success:
                        false

                });

            } catch (historyError) {

                console.error(
                    "FAILED LOGIN HISTORY ERROR:",
                    historyError
                );

            }


            /*
             * Return the same generic message whether
             * the account exists or the password is wrong.
             */
            const failure =
                await recordFailure(
                    req,
                    "wrong password"
                );

            if (await superAdmin.isOwner(user.id)) {
                await audit({
                    req,
                    action: "SUPER_ADMIN_LOGIN_FAILED",
                    entity: "User",
                    entityId: user.id,
                    description: `Wrong password for the super admin account from ${clientIp(req) || "unknown IP"}.`
                });
            }

            return res.status(failure.blocked ? 403 : 401).json({
                success: false,
                code: failure.blocked ? "IP_BLOCKED" : undefined,
                message: failureMessage(
                    "Invalid email or password.",
                    failure
                )
            });
        }


        /* =================================================
           PASSWORD CORRECT
        ================================================= */

        console.log(
            "PASSWORD VERIFIED:",
            user.email
        );


        /* =================================================
           EMAIL MUST BE CONFIRMED (new accounts)
        ================================================= */

        if (
            !user.emailVerified &&
            user.emailVerifyToken &&
            (await getSecurityRules()).requireEmailVerification
        ) {
            return res.status(403).json({
                success: false,
                code: "EMAIL_NOT_VERIFIED",
                email: user.email,
                message:
                    "Please confirm your email first. Open the link we sent to your email, or ask for a new link."
            });
        }

        clearFailures(req);

        /*
         * Reset failed attempts after a successful
         * password verification.
         */

        user.loginAttempts =
            0;

        user.lockUntil =
            null;


        /* =================================================
           DETERMINE ADMIN ACCESS
        ================================================= */

        let isAdmin = false;


        try {

            isAdmin =
                requiresTwoFactorAuthentication(
                    user
                );

        } catch (adminCheckError) {

            console.error(
                "ADMIN ACCESS CHECK ERROR:",
                adminCheckError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to determine account security requirements."

            });

        }


        console.log(
            "LOGIN ADMIN CHECK:",
            {
                email:
                    user.email,

                isAdmin
            }
        );


/* =================================================
   DETERMINE 2FA REQUIREMENT
================================================= */

/*
 * Rules:
 *
 * 2FA OFF + Admin 2FA OFF
 * -----------------------
 * Nobody receives OTP.
 *
 *
 * 2FA OFF + Admin 2FA ON
 * ----------------------
 * Only administrators receive OTP.
 *
 *
 * 2FA ON
 * ----------------------
 * All users receive OTP.
 */

const requires2FA =
    twoFactorEnabled ||
    /* admin sign-ins always need the emailed code */ isAdmin;


        console.log(
            "LOGIN 2FA DECISION:",
            {
                email:
                    user.email,

                isAdmin,

                twoFactorEnabled,

                requireAdminTwoFactor,

                requires2FA
            }
        );


        /* =================================================
           REQUIRE OTP
        ================================================= */

        if (requires2FA) {

            /* =============================================
               AUTHENTICATOR APP (no email code)
               Accounts with an authenticator app answer with
               the app's 6-digit code instead of an emailed one,
               so a stolen email inbox is not enough to sign in.
            ============================================= */
            if (user.totpEnabled && totp.decrypt(user.totpSecret)) {
                user.twoFactorCode = TOTP_MARKER;
                user.twoFactorExpires = new Date(
                    Date.now() + Math.max(1, Number(OTP_EXPIRY_MINUTES) || 10) * 60 * 1000
                );
                user.otpAttempts = 0;
                await user.save();
                return res.status(200).json({
                    success: true,
                    requiresTwoFactor: true,
                    requiresOTP: true,
                    otpMethod: "authenticator",
                    email: user.email,
                    message: "Enter the 6-digit code from your authenticator app."
                });
            }

            console.log(
                "OTP REQUIRED FOR:",
                user.email
            );


            /* =============================================
               GENERATE OTP
            ============================================= */

            let otp;


            try {

                otp =
                    generateOTP();

            } catch (otpGenerationError) {

                console.error(
                    "OTP GENERATION ERROR:",
                    otpGenerationError
                );


                return res.status(500).json({

                    success: false,

                    message:
                        "Unable to generate verification code."

                });

            }


            /* =============================================
               HASH OTP
            ============================================= */

            let hashedOTP;


            try {

                hashedOTP =
                    await bcrypt.hash(
                        String(otp),
                        10
                    );

            } catch (hashError) {

                console.error(
                    "OTP HASH ERROR:",
                    hashError
                );


                return res.status(500).json({

                    success: false,

                    message:
                        "Unable to prepare verification code."

                });

            }


            /* =============================================
               OTP EXPIRATION
            ============================================= */

            const otpExpiryMinutes =
                Math.max(
                    1,
                    Number(
                        OTP_EXPIRY_MINUTES
                    ) || 10
                );


            user.twoFactorCode =
                hashedOTP;

            user.twoFactorExpires =
                new Date(
                    Date.now() +
                    otpExpiryMinutes * 60 * 1000
                );

            /* a new code after a correct password gets fresh tries */
            user.otpAttempts = 0;

            await user.save();


            console.log(
                "OTP STORED:",
                {
                    email:
                        user.email,

                    expires:
                        user.twoFactorExpires
                }
            );


            /* =============================================
               SEND OTP EMAIL
            ============================================= */

            try {

                await sendEmail(

                    user.email,

                    "KAD Marketplace Login Verification",

                    `
                    <div style="
                        font-family: Arial, sans-serif;
                        max-width: 600px;
                        margin: 0 auto;
                        padding: 30px;
                        background: #f7f9fc;
                    ">

                        <div style="
                            background: #ffffff;
                            padding: 30px;
                            border-radius: 12px;
                            border: 1px solid #e5e7eb;
                        ">

                            <h2 style="
                                margin-top: 0;
                                color: #0562be;
                            ">
                                KAD Marketplace
                            </h2>

                            <p>
                                Hello ${user.name || "User"},
                            </p>

                            <p>
                                A login attempt was made on
                                your KAD Marketplace account.
                            </p>

                            <p>
                                Your verification code is:
                            </p>

                            <div style="
                                margin: 25px 0;
                                padding: 20px;
                                text-align: center;
                                background: #f1f5f9;
                                border-radius: 10px;
                            ">

                                <span style="
                                    font-size: 34px;
                                    font-weight: bold;
                                    letter-spacing: 8px;
                                    color: #0562be;
                                ">
                                    ${otp}
                                </span>

                            </div>

                            <p>
                                This verification code will
                                expire in
                                <strong>
                                    ${otpExpiryMinutes} minutes
                                </strong>.
                            </p>

                            <p>
                                If you did not attempt to log
                                in, please secure your account
                                immediately.
                            </p>

                            <p style="
                                color: #6b7280;
                                font-size: 13px;
                            ">
                                Never share this verification
                                code with anyone.
                            </p>

                        </div>

                    </div>
                    `
                );

            } catch (emailError) {

                console.error(
                    "LOGIN OTP EMAIL ERROR:",
                    emailError
                );


                /*
                 * Remove unusable OTP.
                 */

                user.twoFactorCode =
                    null;

                user.twoFactorExpires =
                    null;


                await user.save();


                return res.status(500).json({

                    success: false,

                    message:
                        "Unable to send verification code."

                });

            }


            /* =============================================
               OTP LOGIN RESPONSE
            ============================================= */

            console.log(
                "OTP SENT SUCCESSFULLY:",
                user.email
            );


            return res.status(200).json({

                success:
                    true,

                requiresTwoFactor:
                    true,

                requiresOTP:
                    true,

                email:
                    user.email,

                message:
                    "Verification code sent to your email."

            });

        }


        /* =================================================
           NORMAL LOGIN
        ================================================= */

        console.log(
            "NORMAL LOGIN - NO OTP REQUIRED:",
            user.email
        );


        /* =================================================
           SAVE USER CHANGES
        ================================================= */

        await user.save();


        /* =================================================
           GENERATE JWT
        ================================================= */

        let token;


        try {

            token =
                generateToken(user);

        } catch (tokenError) {

            console.error(
                "LOGIN TOKEN GENERATION ERROR:",
                tokenError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to create login session."

            });

        }


        /* =================================================
           SAVE LOGIN HISTORY
        ================================================= */

        try {

            await saveLoginHistory({

                userId:
                    user.id,

                req,

                success:
                    true

            });

        } catch (historyError) {

            console.error(
                "SUCCESSFUL LOGIN HISTORY ERROR:",
                historyError
            );

        }


        /* =================================================
           SECURITY ALERT
        ================================================= */

        if (securityAlerts) {

            try {

                await createAlert({

                    userId:
                        user.id,

                    title:
                        "Successful Login",

                    description:
                        `${user.email} successfully logged in.`,

                    riskLevel:
                        "Low"

                });

            } catch (alertError) {

                console.error(
                    "SUCCESSFUL LOGIN ALERT ERROR:",
                    alertError
                );

            }

        }


        /* =================================================
           NORMAL LOGIN RESPONSE
        ================================================= */

        console.log(
            "LOGIN SUCCESS:",
            user.email
        );


        console.log(
            "========================================"
        );


        return res.status(200).json({

            success:
                true,

            requiresTwoFactor:
                false,

            requiresOTP:
                false,

            token,

            user:
                formatUserResponse(user)

        });


    } catch (error) {

        /* =================================================
           GLOBAL LOGIN ERROR
        ================================================= */

        console.error(
            "\n========================================"
        );

        console.error(
            "LOGIN ERROR"
        );

        console.error(
            "========================================"
        );

        console.error(
            "MESSAGE:",
            error?.message
        );

        console.error(
            "STACK:",
            error?.stack
        );


        return res.status(500).json({

            success:
                false,

            message:
                "Login failed."

        });

    }

};

/* =========================================================
   VERIFY LOGIN OTP
========================================================= */

exports.verifyLoginOTP = async (req, res) => {

    try {

        console.log("\n========================================");
        console.log("VERIFY LOGIN OTP REQUEST");
        console.log("========================================");


        /* =================================================
           GET REQUEST DATA
        ================================================= */

        const {
            email,
            otp
        } = req.body;


        /* =================================================
           VALIDATE REQUEST
        ================================================= */

        if (!email || !otp) {

            return res.status(400).json({

                success: false,

                message:
                    "Email and verification code are required."

            });

        }


        /* =================================================
           NORMALIZE EMAIL
        ================================================= */

        const normalizedEmail =
            String(email)
                .trim()
                .toLowerCase();


        /* =================================================
           NORMALIZE OTP
        ================================================= */

        const normalizedOTP =
            String(otp)
                .trim();


        /* =================================================
           VALIDATE OTP FORMAT
        ================================================= */

        if (!/^\d{6}$/.test(normalizedOTP)) {

            return res.status(400).json({

                success: false,

                message:
                    "Verification code must be 6 digits."

            });

        }


        /* =================================================
           LOAD SECURITY CONFIGURATION
        ================================================= */

        const security =
            await getSecurityConfiguration();


        /* =================================================
           NORMALIZE BOOLEAN SETTINGS
        ================================================= */

        const toSafeBoolean = (
            value,
            defaultValue = false
        ) => {

            if (
                value === true ||
                value === "true" ||
                value === 1 ||
                value === "1"
            ) {

                return true;

            }

            if (
                value === false ||
                value === "false" ||
                value === 0 ||
                value === "0"
            ) {

                return false;

            }

            return defaultValue;

        };


        const twoFactorEnabled =
            toSafeBoolean(
                security.twoFactorEnabled,
                false
            );


        const requireAdminTwoFactor =
            toSafeBoolean(
                security.requireAdminTwoFactor,
                true
            );


        const securityAlerts =
            toSafeBoolean(
                security.securityAlerts,
                true
            );


        console.log(
            "VERIFY OTP SECURITY CONFIG:",
            {
                twoFactorEnabled,
                requireAdminTwoFactor,
                securityAlerts
            }
        );


        /* =================================================
           FIND USER
        ================================================= */

        const user =
            await findUserWithAccess(
                normalizedEmail
            );


        /* =================================================
           USER NOT FOUND
        ================================================= */

        if (!user) {

            console.warn(
                "VERIFY OTP - USER NOT FOUND:",
                normalizedEmail
            );

            const failure =
                await recordFailure(
                    req,
                    "login code for unknown email"
                );

            return res.status(failure.blocked ? 403 : 401).json({
                success: false,
                message: failureMessage(
                    "Invalid verification request.",
                    failure
                )
            });

        }


        /* =================================================
           CHECK ACCOUNT STATUS
        ================================================= */

        if (
            String(user.status || "")
                .trim()
                .toLowerCase() ===
            "blocked"
        ) {

            console.warn(
                "VERIFY OTP - ACCOUNT BLOCKED:",
                user.email
            );

            return res.status(403).json({

                success: false,

                message:
                    "Your account has been blocked. Please contact support."

            });

        }


        /* =================================================
           CHECK ACTIVE ACCOUNT LOCK
        ================================================= */

        if (
            user.lockUntil &&
            new Date(user.lockUntil).getTime() >
                Date.now()
        ) {

            const remainingMilliseconds =
                new Date(user.lockUntil).getTime() -
                Date.now();


            const remainingMinutes =
                Math.max(
                    1,
                    Math.ceil(
                        remainingMilliseconds /
                        60000
                    )
                );


            return res.status(423).json({

                success: false,

                message:
                    `Account temporarily locked. Try again in ${remainingMinutes} minute(s).`

            });

        }


        /* =================================================
           DETERMINE ADMIN ACCESS
        ================================================= */

        let isAdmin = false;


        try {

            isAdmin =
                requiresTwoFactorAuthentication(
                    user
                );

        } catch (adminCheckError) {

            console.error(
                "VERIFY OTP - ADMIN CHECK ERROR:",
                adminCheckError
            );

            return res.status(500).json({

                success: false,

                message:
                    "Unable to determine account security requirements."

            });

        }


        console.log(
            "VERIFY OTP - ADMIN CHECK:",
            {
                email:
                    user.email,

                isAdmin
            }
        );


        /* =================================================
           DETERMINE 2FA REQUIREMENT
        ================================================= */

        /*
         * SAME LOGIC AS LOGIN()
         *
         * Global 2FA ON:
         * -> Everyone requires OTP
         *
         * Global 2FA OFF + Admin 2FA ON:
         * -> Administrators require OTP
         *
         * Global 2FA OFF + Admin 2FA OFF:
         * -> Nobody requires OTP
         */

        const requires2FA =
            twoFactorEnabled ||
            /* admin sign-ins always need the emailed code */ isAdmin;


        console.log(
            "VERIFY OTP - 2FA DECISION:",
            {
                email:
                    user.email,

                isAdmin,

                twoFactorEnabled,

                requireAdminTwoFactor,

                requires2FA
            }
        );


        /* =================================================
           2FA NOT REQUIRED
        ================================================= */

        if (!requires2FA) {

            return res.status(403).json({

                success: false,

                message:
                    "This account does not require two-factor authentication."

            });

        }


        /* =================================================
           CHECK OTP EXISTS
        ================================================= */

        if (!user.twoFactorCode) {

            console.warn(
                "VERIFY OTP - NO ACTIVE OTP:",
                user.email
            );

            return res.status(400).json({

                success: false,

                message:
                    "No active verification code found. Please log in again."

            });

        }


        /* =================================================
           CHECK OTP EXPIRATION EXISTS
        ================================================= */

        if (!user.twoFactorExpires) {

            console.warn(
                "VERIFY OTP - NO OTP EXPIRATION:",
                user.email
            );


            user.twoFactorCode =
                null;

            user.twoFactorExpires =
                null;


            await user.save();


            return res.status(400).json({

                success: false,

                message:
                    "No active verification code found. Please log in again."

            });

        }


        /* =================================================
           PARSE OTP EXPIRATION
        ================================================= */

        const otpExpiration =
            new Date(
                user.twoFactorExpires
            );


        if (
            Number.isNaN(
                otpExpiration.getTime()
            )
        ) {

            console.error(
                "VERIFY OTP - INVALID OTP EXPIRATION:",
                {
                    email:
                        user.email,

                    twoFactorExpires:
                        user.twoFactorExpires
                }
            );


            user.twoFactorCode =
                null;

            user.twoFactorExpires =
                null;


            await user.save();


            return res.status(400).json({

                success: false,

                message:
                    "Invalid verification session. Please log in again."

            });

        }


        /* =================================================
           CHECK OTP EXPIRATION
        ================================================= */

        if (
            otpExpiration.getTime() <=
            Date.now()
        ) {

            console.warn(
                "VERIFY OTP - OTP EXPIRED:",
                user.email
            );


            user.twoFactorCode =
                null;

            user.twoFactorExpires =
                null;


            await user.save();


            return res.status(400).json({

                success: false,

                message:
                    "Verification code has expired. Please log in again."

            });

        }


        /* =================================================
           VERIFY OTP
        ================================================= */

        let validOTP = false;


        try {

            validOTP =
                user.twoFactorCode === TOTP_MARKER
                    ? await totp.verifyUser(user, normalizedOTP)
                    : await bcrypt.compare(
                        normalizedOTP,
                        user.twoFactorCode
                    );

        } catch (otpError) {

            console.error(
                "VERIFY OTP - BCRYPT ERROR:",
                otpError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to verify authentication code."

            });

        }


        console.log(
            "VERIFY OTP - RESULT:",
            {
                email:
                    user.email,

                validOTP
            }
        );


        /* =================================================
           INVALID OTP
        ================================================= */

        if (!validOTP) {
            try {
                await saveLoginHistory({
                    userId: user.id,
                    req,
                    success: false
                });
            } catch (historyError) {
                console.error(
                    "VERIFY OTP - FAILED LOGIN HISTORY ERROR:",
                    historyError
                );
            }

            /* a code can only be guessed a few times */
            user.otpAttempts =
                (Number(user.otpAttempts) || 0) + 1;

            if (user.otpAttempts >= MAX_CODE_ATTEMPTS) {
                user.twoFactorCode = null;
                user.twoFactorExpires = null;
            }

            await user.save();

            const failure =
                await recordFailure(
                    req,
                    "wrong login code"
                );

            return res.status(failure.blocked ? 403 : 400).json({
                success: false,
                code: failure.blocked ? "IP_BLOCKED" : undefined,
                message: user.twoFactorCode
                    ? failureMessage("Invalid verification code.", failure)
                    : failureMessage("Too many wrong codes. Please sign in again.", failure)
            });
        }


        /* =================================================
           OTP VERIFIED
        ================================================= */

        console.log(
            "VERIFY OTP - CODE VALID:",
            user.email
        );


        /* =================================================
           CLEAR OTP
        ================================================= */

        user.twoFactorCode = null;
        user.twoFactorExpires = null;

        /* =================================================
           RESET LOGIN SECURITY STATE
        ================================================= */

        user.loginAttempts = 0;
        user.lockUntil = null;
        user.otpAttempts = 0;

        await user.save();

        clearFailures(req);


        /* =================================================
           GENERATE JWT
        ================================================= */

        let token;


        try {

            token =
                generateToken(user);

        } catch (tokenError) {

            console.error(
                "VERIFY OTP - TOKEN GENERATION ERROR:",
                tokenError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Authentication completed, but we could not create your login session."

            });

        }


        /* =================================================
           SAVE SUCCESSFUL LOGIN HISTORY
        ================================================= */

        try {

            await saveLoginHistory({

                userId:
                    user.id,

                req,

                success:
                    true

            });

        } catch (historyError) {

            console.error(
                "VERIFY OTP - LOGIN HISTORY ERROR:",
                historyError
            );

        }


        /* =================================================
           SECURITY ALERT
        ================================================= */

        if (securityAlerts) {

            try {

                await createAlert({

                    userId:
                        user.id,

                    title:
                        "Two-Factor Authentication Successful",

                    description:
                        `${user.email} successfully completed two-factor authentication.`,

                    riskLevel:
                        "Low"

                });

            } catch (alertError) {

                console.error(
                    "VERIFY OTP - SECURITY ALERT ERROR:",
                    alertError
                );

            }

        }


        /* =================================================
           SUCCESS RESPONSE
        ================================================= */

        console.log(
            "VERIFY OTP - LOGIN SUCCESS:",
            user.email
        );


        console.log(
            "========================================"
        );


        return res.status(200).json({

            success:
                true,

            message:
                "Verification successful.",

            requiresTwoFactor:
                true,

            requiresOTP:
                true,

            token,

            user:
                formatUserResponse(user)

        });


    } catch (error) {

        /* =================================================
           GLOBAL ERROR HANDLER
        ================================================= */

        console.error(
            "\n========================================"
        );

        console.error(
            "VERIFY LOGIN OTP ERROR"
        );

        console.error(
            "========================================"
        );

        console.error(
            "MESSAGE:",
            error?.message
        );

        console.error(
            "STACK:",
            error?.stack
        );


        return res.status(500).json({

            success:
                false,

            message:
                "Unable to verify authentication code."

        });

    }

};

/* =========================================================
   RESEND LOGIN OTP
========================================================= */

exports.resendLoginOTP = async (req, res) => {

    try {

        console.log("\n========================================");
        console.log("RESEND LOGIN OTP REQUEST");
        console.log("========================================");


        /* =================================================
           GET REQUEST DATA
        ================================================= */

        const {
            email
        } = req.body;


        /* =================================================
           VALIDATE EMAIL
        ================================================= */

        if (!email) {

            return res.status(400).json({

                success: false,

                message:
                    "Email is required."

            });

        }


        /* =================================================
           NORMALIZE EMAIL
        ================================================= */

        const normalizedEmail =
            String(email)
                .trim()
                .toLowerCase();


        console.log(
            "RESEND OTP EMAIL:",
            normalizedEmail
        );


        /* =================================================
           LOAD SECURITY CONFIGURATION
        ================================================= */

        const security =
            await getSecurityConfiguration();


        /* =================================================
           SAFE BOOLEAN CONVERTER
        ================================================= */

        const toSafeBoolean = (
            value,
            defaultValue = false
        ) => {

            if (
                value === true ||
                value === "true" ||
                value === 1 ||
                value === "1"
            ) {

                return true;

            }


            if (
                value === false ||
                value === "false" ||
                value === 0 ||
                value === "0"
            ) {

                return false;

            }


            return defaultValue;

        };


        /* =================================================
           NORMALIZE SECURITY SETTINGS
        ================================================= */

        const twoFactorEnabled =
            toSafeBoolean(
                security.twoFactorEnabled,
                false
            );


        const requireAdminTwoFactor =
            toSafeBoolean(
                security.requireAdminTwoFactor,
                true
            );


        const securityAlerts =
            toSafeBoolean(
                security.securityAlerts,
                true
            );


        console.log(
            "RESEND OTP SECURITY CONFIG:",
            {
                twoFactorEnabled,
                requireAdminTwoFactor,
                securityAlerts
            }
        );


        /* =================================================
           FIND USER
        ================================================= */

        const user =
            await findUserWithAccess(
                normalizedEmail
            );


        /* =================================================
           USER NOT FOUND
        ================================================= */

        if (!user) {

            console.warn(
                "RESEND OTP - USER NOT FOUND:",
                normalizedEmail
            );


            return res.status(401).json({

                success: false,

                message:
                    "Invalid account or verification session."

            });

        }


        console.log(
            "RESEND OTP USER FOUND:",
            {
                id:
                    user.id,

                email:
                    user.email,

                status:
                    user.status
            }
        );


        /* =================================================
           CHECK ACCOUNT STATUS
        ================================================= */

        const accountStatus =
            String(
                user.status || ""
            )
                .trim()
                .toLowerCase();


        if (accountStatus === "blocked") {

            console.warn(
                "RESEND OTP - ACCOUNT BLOCKED:",
                user.email
            );


            return res.status(403).json({

                success: false,

                message:
                    "Your account has been blocked. Please contact support."

            });

        }


        /* =================================================
           CHECK TEMPORARY ACCOUNT LOCK
        ================================================= */

        if (
            user.lockUntil &&
            new Date(user.lockUntil).getTime() >
                Date.now()
        ) {

            const remainingMilliseconds =
                new Date(
                    user.lockUntil
                ).getTime() -
                Date.now();


            const remainingMinutes =
                Math.max(
                    1,
                    Math.ceil(
                        remainingMilliseconds /
                        60000
                    )
                );


            console.warn(
                "RESEND OTP - ACCOUNT TEMPORARILY LOCKED:",
                {
                    email:
                        user.email,

                    remainingMinutes
                }
            );


            return res.status(423).json({

                success: false,

                message:
                    `Account temporarily locked. Try again in ${remainingMinutes} minute(s).`

            });

        }


        /* =================================================
           DETERMINE ADMIN ACCESS
        ================================================= */

        let isAdmin = false;


        try {

            isAdmin =
                requiresTwoFactorAuthentication(
                    user
                );

        } catch (adminCheckError) {

            console.error(
                "RESEND OTP - ADMIN CHECK ERROR:",
                adminCheckError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to determine account security requirements."

            });

        }


        console.log(
            "RESEND OTP ADMIN CHECK:",
            {
                email:
                    user.email,

                isAdmin
            }
        );


        /* =================================================
           DETERMINE 2FA REQUIREMENT
        ================================================= */

        /*
         * IMPORTANT
         * -------------------------------------------------
         *
         * This MUST use the SAME logic as login().
         *
         * Rules:
         *
         * 1. Global 2FA ON
         *    -> Everyone requires OTP.
         *
         * 2. Global 2FA OFF + Admin 2FA ON
         *    -> Administrators require OTP.
         *
         * 3. Global 2FA OFF + Admin 2FA OFF
         *    -> Nobody requires OTP.
         *
         */

        const requires2FA =
            twoFactorEnabled ||
            /* admin sign-ins always need the emailed code */ isAdmin;


        console.log(
            "RESEND OTP 2FA DECISION:",
            {
                email:
                    user.email,

                isAdmin,

                twoFactorEnabled,

                requireAdminTwoFactor,

                requires2FA
            }
        );


        /* =================================================
           2FA NOT REQUIRED
        ================================================= */

        if (!requires2FA) {

            console.warn(
                "RESEND OTP REJECTED - 2FA NOT REQUIRED:",
                {
                    email:
                        user.email,

                    isAdmin,

                    twoFactorEnabled,

                    requireAdminTwoFactor
                }
            );


            return res.status(403).json({

                success: false,

                requiresTwoFactor: false,

                requiresOTP: false,

                message:
                    "This account does not require two-factor authentication."

            });

        }


        /* =================================================
           OPTIONAL SECURITY:
           ONLY ALLOW RESEND WHEN A LOGIN OTP SESSION
           EXISTS OR AN OTP WAS RECENTLY GENERATED
        ================================================= */

        /*
         * We intentionally do not require an existing OTP
         * here because the original login request may have
         * failed to save an OTP before the user requests
         * resend.
         *
         * A new OTP will replace any existing OTP.
         */


        /* =================================================
           ONLY AFTER A CORRECT PASSWORD
           A new code is only sent while a sign-in that
           passed the password step is waiting (code still
           on the account, issued less than 15 minutes ago,
           not used up by wrong guesses). Without this,
           anyone could ask for codes and guess them.
        ================================================= */

        const challengeStarted =
            user.twoFactorExpires
                ? new Date(user.twoFactorExpires).getTime() -
                    Math.max(1, Number(OTP_EXPIRY_MINUTES) || 10) * 60 * 1000
                : 0;

        /* authenticator sign-ins never fall back to an emailed code */
        if (user.twoFactorCode === TOTP_MARKER) {
            return res.status(400).json({
                success: false,
                message: "Use the 6-digit code from your authenticator app. Lost your phone? Ask the super admin to reset it."
            });
        }

        if (
            !user.twoFactorCode ||
            !challengeStarted ||
            Date.now() - challengeStarted > 15 * 60 * 1000 ||
            (Number(user.otpAttempts) || 0) >= MAX_CODE_ATTEMPTS
        ) {
            return res.status(400).json({
                success: false,
                message: "Please sign in again with your email and password."
            });
        }

        /* =================================================
           GENERATE OTP
        ================================================= */

        let otp;

        try {
            otp = generateOTP();
        } catch (otpGenerationError) {
            console.error(
                "RESEND OTP - GENERATION ERROR:",
                otpGenerationError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to generate verification code."

            });

        }


        /* =================================================
           VALIDATE GENERATED OTP
        ================================================= */

        const normalizedGeneratedOTP =
            String(otp)
                .trim();


        if (
            !/^\d{6}$/.test(
                normalizedGeneratedOTP
            )
        ) {

            console.error(
                "RESEND OTP - INVALID GENERATED OTP"
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to generate a valid verification code."

            });

        }


        /* =================================================
           HASH OTP
        ================================================= */

        let hashedOTP;


        try {

            hashedOTP =
                await bcrypt.hash(
                    normalizedGeneratedOTP,
                    10
                );

        } catch (hashError) {

            console.error(
                "RESEND OTP - HASH ERROR:",
                hashError
            );


            return res.status(500).json({

                success: false,

                message:
                    "Unable to prepare verification code."

            });

        }


        /* =================================================
           OTP EXPIRATION
        ================================================= */

        const otpExpiryMinutes =
            Math.max(
                1,
                Number(
                    OTP_EXPIRY_MINUTES
                ) || 10
            );


        const otpExpiration =
            new Date(
                Date.now() +
                otpExpiryMinutes *
                60 *
                1000
            );


        /* =================================================
           STORE OTP
        ================================================= */

        user.twoFactorCode =
            hashedOTP;


        user.twoFactorExpires =
            otpExpiration;


        await user.save();


        console.log(
            "RESEND OTP - OTP STORED:",
            {
                email:
                    user.email,

                expires:
                    otpExpiration
            }
        );


        /* =================================================
           SEND OTP EMAIL
        ================================================= */

        try {

            await sendEmail(

                user.email,

                "KAD Marketplace Login Verification Code",

                `
                <div style="
                    font-family: Arial, sans-serif;
                    max-width: 600px;
                    margin: 0 auto;
                    padding: 30px;
                    background: #f7f9fc;
                ">

                    <div style="
                        background: #ffffff;
                        padding: 30px;
                        border-radius: 14px;
                        border: 1px solid #e5e7eb;
                    ">

                        <h2 style="
                            margin-top: 0;
                            color: #0562be;
                            font-size: 24px;
                        ">
                            KAD Marketplace
                        </h2>


                        <p style="
                            color: #374151;
                            font-size: 15px;
                        ">
                            Hello ${user.name || "User"},
                        </p>


                        <p style="
                            color: #374151;
                            font-size: 15px;
                            line-height: 1.6;
                        ">
                            A new verification code has been
                            requested for your KAD Marketplace
                            login.
                        </p>


                        <p style="
                            color: #374151;
                            font-size: 15px;
                        ">
                            Your new verification code is:
                        </p>


                        <div style="
                            margin: 28px 0;
                            padding: 22px;
                            text-align: center;
                            background: #f1f5f9;
                            border-radius: 12px;
                        ">

                            <span style="
                                font-size: 36px;
                                font-weight: 700;
                                letter-spacing: 9px;
                                color: #0562be;
                            ">
                                ${normalizedGeneratedOTP}
                            </span>

                        </div>


                        <p style="
                            color: #374151;
                            font-size: 14px;
                            line-height: 1.6;
                        ">
                            This verification code will expire
                            in
                            <strong>
                                ${otpExpiryMinutes} minutes
                            </strong>.
                        </p>


                        <p style="
                            color: #374151;
                            font-size: 14px;
                            line-height: 1.6;
                        ">
                            If you did not attempt to log in,
                            please secure your account and
                            contact KAD Marketplace support.
                        </p>


                        <div style="
                            margin-top: 25px;
                            padding-top: 20px;
                            border-top: 1px solid #e5e7eb;
                        ">

                            <p style="
                                margin: 0;
                                color: #64748b;
                                font-size: 12px;
                            ">
                                Never share this verification
                                code with anyone.
                            </p>


                            <p style="
                                margin-top: 8px;
                                color: #64748b;
                                font-size: 12px;
                            ">
                                This is an automated message
                                from KAD Marketplace.
                            </p>

                        </div>

                    </div>

                </div>
                `
            );

        } catch (emailError) {

            console.error(
                "RESEND OTP - EMAIL ERROR:",
                emailError
            );


            /*
             * Remove the OTP because delivery failed.
             */

            user.twoFactorCode =
                null;

            user.twoFactorExpires =
                null;


            await user.save();


            return res.status(500).json({

                success: false,

                message:
                    "Unable to send verification code."

            });

        }


        /* =================================================
           SECURITY ALERT
        ================================================= */

        if (securityAlerts) {

            try {

                await createAlert({

                    userId:
                        user.id,

                    title:
                        "Login Verification Code Resent",

                    description:
                        `A new login verification code was generated for ${user.email}.`,

                    riskLevel:
                        "Low"

                });

            } catch (alertError) {

                console.error(
                    "RESEND OTP - SECURITY ALERT ERROR:",
                    alertError
                );

            }

        }


        /* =================================================
           SUCCESS
        ================================================= */

        console.log(
            "RESEND OTP SUCCESS:",
            {
                email:
                    user.email,

                isAdmin,

                requires2FA,

                expires:
                    otpExpiration
            }
        );


        console.log(
            "========================================"
        );


        return res.status(200).json({

            success:
                true,

            requiresTwoFactor:
                true,

            requiresOTP:
                true,

            email:
                user.email,

            expiresAt:
                otpExpiration,

            message:
                "A new verification code has been sent to your email."

        });


    } catch (error) {

        /* =================================================
           GLOBAL ERROR
        ================================================= */

        console.error(
            "\n========================================"
        );

        console.error(
            "RESEND LOGIN OTP ERROR"
        );

        console.error(
            "========================================"
        );

        console.error(
            "MESSAGE:",
            error?.message
        );

        console.error(
            "STACK:",
            error?.stack
        );


        return res.status(500).json({

            success:
                false,

            message:
                "Unable to resend verification code."

        });

    }

};

/* =========================================================
   FORGOT PASSWORD
========================================================= */

exports.forgotPassword = async (req, res) => {

    try {

        const {
            email
        } = req.body;


        if (!email) {

            return res.status(400).json({
                success: false,

                message:
                    "Email is required."
            });
        }


        const normalizedEmail =
            String(email)
                .trim()
                .toLowerCase();


        const user =
            await User.findOne({
                where: {
                    email:
                        normalizedEmail
                }
            });


        /* same answer whether or not the account exists */
        const genericResponse = {
            success: true,
            message: "If an account exists for this email, a password reset code has been sent to it."
        };

        if (!user) {
            await recordFailure(
                req,
                "password reset for unknown email"
            );

            return res.status(200).json(genericResponse);
        }

        const requestIp = clientIp(req) || "unknown IP";

        await audit({
            req,
            action: "PASSWORD_RESET_REQUESTED",
            entity: "User",
            entityId: user.id,
            description: `Password reset code requested for ${user.email} from ${requestIp}.`
        });

        if (await superAdmin.isOwner(user.id)) {
            try {
                const { SecurityAlert } = require("../models");
                await SecurityAlert.create({
                    userId: user.id,
                    title: "Super admin password reset requested",
                    description: `Someone asked to reset the super admin password from ${requestIp}. If this was not you, do not share the code.`,
                    riskLevel: "High"
                });
            } catch (alertError) {
                console.error("RESET ALERT ERROR:", alertError.message);
            }
        }

        const otp = generateOTP();

        const hashedOTP =
            await bcrypt.hash(
                otp,
                10
            );


        user.resetOTP =
            hashedOTP;

        user.resetOTPExpires =
            new Date(
                Date.now() +
                RESET_OTP_EXPIRY_MINUTES *
                60 *
                1000
            );

        user.resetVerified = false;
        user.otpAttempts = 0;

        await user.save();

        await sendEmail(
    user.email,
    "KAD Marketplace Password Reset",
    `
    <div style="
        font-family:Arial,sans-serif;
        max-width:600px;
        margin:0 auto;
        padding:30px;
        background:#f8fafc;
        border-radius:12px;
    ">

        <h2 style="
            color:#0562be;
            margin-bottom:20px;
        ">
            KAD Marketplace
        </h2>

        <h3>
            Password Reset Request
        </h3>

        <p>
            Hello ${user.name},
        </p>

        <p>
            We received a request to reset the password
            for your KAD Marketplace account.
        </p>

        <p>
            Your password reset code is:
        </p>

        <div style="
            margin:25px 0;
            padding:20px;
            text-align:center;
            background:#ffffff;
            border-radius:10px;
        ">

            <h1 style="
                font-size:36px;
                letter-spacing:8px;
                color:#0562be;
                margin:0;
            ">
                ${otp}
            </h1>

        </div>

        <p>
            This code expires in
            <strong>${RESET_OTP_EXPIRY_MINUTES} minutes</strong>.
        </p>

        <p>
            If you did not request a password reset,
            you can safely ignore this email.
        </p>

        <p style="
            color:#64748b;
            font-size:13px;
            margin-top:30px;
        ">
            This is an automated message from KAD Marketplace.
        </p>

    </div>
    `
);

        return res.status(200).json(genericResponse);

    } catch (error) {

        console.error(
            "FORGOT PASSWORD ERROR:",
            error
        );

        return res.status(500).json({

            success: false,

            message:
                "Unable to process password reset request."
        });
    }
};


/* =========================================================
   VERIFY RESET OTP
========================================================= */

exports.verifyResetOTP = async (req, res) => {

    try {

        const {
            email,
            otp
        } = req.body;


        if (!email || !otp) {

            return res.status(400).json({
                success: false,

                message:
                    "Email and verification code are required."
            });
        }


        const normalizedEmail =
            String(email)
                .trim()
                .toLowerCase();


        const user =
            await User.findOne({
                where: {
                    email:
                        normalizedEmail
                }
            });


        if (!user) {
            const failure =
                await recordFailure(
                    req,
                    "reset code for unknown email"
                );

            return res.status(failure.blocked ? 403 : 400).json({
                success: false,
                message: failureMessage(
                    "Invalid verification code.",
                    failure
                )
            });
        }

        if (
            !user.resetOTP ||
            !user.resetOTPExpires
        ) {

            return res.status(400).json({
                success: false,

                message:
                    "No password reset request found."
            });
        }


        if (
            new Date(
                user.resetOTPExpires
            ) < new Date()
        ) {

            return res.status(400).json({
                success: false,

                message:
                    "Password reset code has expired."
            });
        }


        const validOTP =
            await bcrypt.compare(
                String(otp).trim(),
                user.resetOTP
            );


        if (!validOTP) {
            /* a reset code can only be guessed a few times */
            user.otpAttempts =
                (Number(user.otpAttempts) || 0) + 1;

            if (user.otpAttempts >= MAX_CODE_ATTEMPTS) {
                user.resetOTP = null;
                user.resetOTPExpires = null;
                user.resetVerified = false;
            }

            await user.save();

            const failure =
                await recordFailure(
                    req,
                    "wrong password reset code"
                );

            return res.status(failure.blocked ? 403 : 400).json({
                success: false,
                code: failure.blocked ? "IP_BLOCKED" : undefined,
                message: user.resetOTP
                    ? failureMessage("Invalid verification code.", failure)
                    : failureMessage("Too many wrong codes. Please request a new reset code.", failure)
            });
        }

        clearFailures(req);

        user.resetVerified = true;

        await user.save();


        return res.status(200).json({

            success: true,

            message:
                "Verification successful."
        });

    } catch (error) {

        console.error(
            "VERIFY RESET OTP ERROR:",
            error
        );

        return res.status(500).json({

            success: false,

            message:
                "Unable to verify reset code."
        });
    }
};


/* =========================================================
   RESET PASSWORD
========================================================= */

exports.resetPassword = async (req, res) => {

    try {

        const {
            email,
            newPassword
        } = req.body;


        if (!email || !newPassword) {

            return res.status(400).json({
                success: false,

                message:
                    "Email and new password are required."
            });
        }


        const normalizedEmail =
            String(email)
                .trim()
                .toLowerCase();


        const user =
            await User.findOne({
                where: {
                    email:
                        normalizedEmail
                }
            });


        if (!user) {
            return res.status(403).json({
                success: false,
                message: "Password reset verification is required."
            });
        }

        if (
            !user.resetOTPExpires ||
            new Date(user.resetOTPExpires).getTime() < Date.now()
        ) {
            user.resetVerified = false;
            user.resetOTP = null;
            user.resetOTPExpires = null;
            await user.save();

            return res.status(403).json({
                success: false,
                message: "Your reset session has expired. Please request a new code."
            });
        }

        if (!user.resetVerified) {

            return res.status(403).json({
                success: false,

                message:
                    "Password reset verification is required."
            });
        }


        {
            const { getSiteRules, checkPassword } = require("../services/siteRules");
            const passwordProblem = checkPassword(await getSiteRules(), newPassword);
            if (passwordProblem) {
                return res.status(400).json({
                    success: false,
                    message: passwordProblem
                });
            }
        }


        const hashedPassword =
            await bcrypt.hash(
                String(newPassword),
                10
            );


        user.password = hashedPassword;
        user.resetOTP = null;
        user.resetOTPExpires = null;
        user.resetVerified = false;
        user.otpAttempts = 0;
        user.loginAttempts = 0;
        user.lockUntil = null;

        /* sign the account out everywhere */
        user.tokenVersion =
            (Number(user.tokenVersion) || 0) + 1;

        await user.save();

        await audit({
            req,
            action: "PASSWORD_RESET_DONE",
            entity: "User",
            entityId: user.id,
            description: `Password reset completed for ${user.email} from ${clientIp(req) || "unknown IP"}. All sessions were signed out.`
        });


        return res.status(200).json({

            success: true,

            message:
                "Password reset successfully."
        });

    } catch (error) {

        console.error(
            "RESET PASSWORD ERROR:",
            error
        );

        return res.status(500).json({

            success: false,

            message:
                "Unable to reset password."
        });
    }
};


/* =========================================================
   GET CURRENT USER
========================================================= */

exports.getCurrentUser = async (req, res) => {

    try {

        const user =
            await User.findByPk(
                req.user.id,
                {
                    include: [
                        {
                            model: Role,
                            as: "roles",

                            through: {
                                attributes: []
                            },

                            include: [
                                {
                                    model: Permission,
                                    as: "permissions",

                                    through: {
                                        attributes: []
                                    }
                                }
                            ]
                        }
                    ]
                }
            );


        if (!user) {

            return res.status(404).json({
                success: false,

                message:
                    "User not found."
            });
        }


        return res.status(200).json({

            success: true,

            user:
                formatUserResponse(user)
        });

    } catch (error) {

        console.error(
            "GET CURRENT USER ERROR:",
            error
        );

        return res.status(500).json({

            success: false,

            message:
                "Unable to retrieve user."
        });
    }
};
/* =========================================================
   VERIFY EMAIL (link from the sign-up email)
   POST /api/auth/verify-email  { token }
========================================================= */

exports.verifyEmail = async (req, res) => {
    try {
        const token = String(req.body?.token || req.query?.token || "").trim();

        if (!/^[a-f0-9]{64}$/i.test(token)) {
            return res.status(400).json({
                success: false,
                message: "This confirmation link is not valid."
            });
        }

        const user = await User.findOne({
            where: { emailVerifyToken: hashToken(token) }
        });

        if (!user) {
            return res.status(400).json({
                success: false,
                message: "This confirmation link is not valid or was already used. Try signing in."
            });
        }

        if (
            user.emailVerifyExpires &&
            new Date(user.emailVerifyExpires).getTime() < Date.now()
        ) {
            return res.status(400).json({
                success: false,
                code: "LINK_EXPIRED",
                email: user.email,
                message: "This confirmation link has expired. Ask for a new one from the sign-in page."
            });
        }

        user.emailVerified = true;
        user.emailVerifyToken = null;
        user.emailVerifyExpires = null;
        await user.save();

        await audit({
            req,
            action: "EMAIL_VERIFIED",
            entity: "User",
            entityId: user.id,
            description: `${user.email} confirmed their email address.`
        });

        return res.json({
            success: true,
            message: "Your email is confirmed. You can now sign in."
        });
    } catch (error) {
        console.error("VERIFY EMAIL ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Unable to confirm your email right now."
        });
    }
};

/* =========================================================
   RESEND EMAIL CONFIRMATION LINK
   POST /api/auth/resend-verification  { email }
========================================================= */

exports.resendVerification = async (req, res) => {
    const genericResponse = {
        success: true,
        message: "If this email has an account that is not confirmed yet, a new confirmation link has been sent."
    };

    try {
        const email = String(req.body?.email || "").trim().toLowerCase();
        if (!email) {
            return res.status(400).json({ success: false, message: "Email is required." });
        }

        const user = await User.findOne({ where: { email } });
        if (!user || user.emailVerified || !user.emailVerifyToken) {
            return res.json(genericResponse);
        }

        const token = newVerifyToken();
        user.emailVerifyToken = hashToken(token);
        user.emailVerifyExpires = new Date(Date.now() + EMAIL_VERIFY_HOURS * 60 * 60 * 1000);
        await user.save();

        try {
            await sendVerificationEmail(user, token);
        } catch (emailError) {
            console.error("RESEND VERIFICATION EMAIL ERROR:", emailError);
            return res.status(500).json({ success: false, message: "Could not send the email. Please try again later." });
        }

        return res.json(genericResponse);
    } catch (error) {
        console.error("RESEND VERIFICATION ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to send the link right now." });
    }
};

/* helpers shared with the profile page */
exports.helpers = {
    hashToken,
    newVerifyToken,
    phoneKeyOf,
    sendVerificationEmail,
    EMAIL_VERIFY_HOURS
};

/* =========================================================
   SIGN-UP WITH AN EMAILED CODE
   1. POST /api/auth/register          checks the form, emails a
                                       6-digit code, keeps the sign-up
                                       as "pending" (no account yet)
   2. POST /api/auth/register/verify   { email, otp } -> account created
   3. POST /api/auth/register/resend   { email } -> new code
========================================================= */

const SIGNUP_CODE_MINUTES = 10;
const SIGNUP_MAX_SENDS = 5;

const sendSignupCode = async (email, name, code) => {
    const safeName = escapeHtml(name || "there");
    const link = `${SITE_URL}/register?verify=${encodeURIComponent(email)}`;
    await sendEmail(
        email,
        `${code} is your KAD Marketplace sign-up code`,
        `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:30px;background:#f7f9fc">
            <div style="background:#ffffff;padding:30px;border-radius:12px;border:1px solid #e5e7eb">
                <h2 style="margin-top:0;color:#0562be">KAD Marketplace</h2>
                <p>Hello ${safeName},</p>
                <p>Use this code to confirm your email and finish creating your account:</p>
                <div style="margin:25px 0;padding:20px;text-align:center;background:#f1f5f9;border-radius:10px">
                    <span style="font-size:34px;font-weight:bold;letter-spacing:8px;color:#0562be">${code}</span>
                </div>
                <p>The code works for ${SIGNUP_CODE_MINUTES} minutes. Your account is only created after you enter it.</p>
                <p style="font-size:13px;color:#6b7280">Closed the page? Enter the code here: <a href="${link}">${link}</a></p>
                <p style="font-size:13px;color:#6b7280">If you did not sign up, ignore this email. Never share this code.</p>
            </div>
        </div>`,
        `Your KAD Marketplace sign-up code is ${code}. It works for ${SIGNUP_CODE_MINUTES} minutes.`
    );
};

async function startPendingRegistration(req, res, data) {
    const { PendingRegistration } = require("../models");
    const code = generateOTP();
    const now = new Date();
    const values = {
        email: data.email,
        data: JSON.stringify(data),
        codeHash: await bcrypt.hash(code, 10),
        expiresAt: new Date(now.getTime() + SIGNUP_CODE_MINUTES * 60 * 1000),
        attempts: 0,
        lastSentAt: now,
        ipAddress: clientIp(req) || null
    };

    const existing = await PendingRegistration.findOne({ where: { email: data.email } });
    if (existing) {
        if (existing.lastSentAt && now - new Date(existing.lastSentAt) < 60 * 1000) {
            return res.status(429).json({
                success: false,
                message: "A code was sent less than a minute ago. Check your email (and spam folder), or wait a minute."
            });
        }
        /* a new sign-up for the same email within the hour counts towards the send limit */
        const recent = now - new Date(existing.createdAt) < 60 * 60 * 1000;
        const sends = recent ? (Number(existing.sends) || 0) + 1 : 1;
        if (sends > SIGNUP_MAX_SENDS) {
            return res.status(429).json({ success: false, message: "Too many codes requested for this email. Try again in an hour." });
        }
        await existing.update({ ...values, sends, ...(recent ? {} : { createdAt: now }) });
    } else {
        await PendingRegistration.create({ ...values, sends: 1 });
    }

    try {
        await sendSignupCode(data.email, data.name, code);
    } catch (error) {
        console.error("SIGN-UP CODE EMAIL ERROR:", error);
        return res.status(500).json({ success: false, message: "We could not send the code to your email. Please try again." });
    }

    return res.status(200).json({
        success: true,
        requiresOtp: true,
        requiresEmailVerification: true,
        email: data.email,
        message: `We sent a 6-digit code to ${data.email}. Enter it to finish creating your account.`
    });
}

exports.verifyRegistration = async (req, res) => {
    try {
        const { PendingRegistration } = require("../models");
        const email = String(req.body?.email || "").trim().toLowerCase();
        const code = String(req.body?.otp || req.body?.code || "").trim();

        if (!email || !/^\d{6}$/.test(code)) {
            return res.status(400).json({ success: false, message: "Enter the 6-digit code from your email." });
        }

        const pending = await PendingRegistration.findOne({ where: { email } });
        if (!pending) {
            const failure = await recordFailure(req, "sign-up code for unknown email");
            return res.status(failure.blocked ? 403 : 400).json({
                success: false,
                message: failureMessage("No sign-up is waiting for this email. Please fill in the sign-up form again.", failure)
            });
        }

        if (new Date(pending.expiresAt).getTime() < Date.now()) {
            return res.status(400).json({ success: false, code: "CODE_EXPIRED", message: "This code has expired. Ask for a new code." });
        }

        if (!(await bcrypt.compare(code, pending.codeHash))) {
            pending.attempts = (Number(pending.attempts) || 0) + 1;
            if (pending.attempts >= MAX_CODE_ATTEMPTS) {
                pending.expiresAt = new Date(0);
            }
            await pending.save();
            const failure = await recordFailure(req, "wrong sign-up code");
            return res.status(failure.blocked ? 403 : 400).json({
                success: false,
                code: failure.blocked ? "IP_BLOCKED" : undefined,
                message: pending.attempts >= MAX_CODE_ATTEMPTS
                    ? failureMessage("Too many wrong codes. Ask for a new code.", failure)
                    : failureMessage("Wrong code.", failure)
            });
        }

        clearFailures(req);

        /* create the account now, running every sign-up check again */
        const data = JSON.parse(pending.data);
        await pending.destroy();
        req.body = {
            name: data.name,
            email: data.email,
            phone: data.phone,
            ghanaCard: data.ghanaCard,
            region: data.region,
            city: data.city,
            address: data.address,
            password: "confirmed"
        };
        req._signupConfirmed = true;
        req._pendingPasswordHash = data.passwordHash;
        return exports.register(req, res);
    } catch (error) {
        console.error("VERIFY SIGN-UP ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to finish creating your account right now." });
    }
};

exports.resendRegistrationCode = async (req, res) => {
    try {
        const { PendingRegistration } = require("../models");
        const email = String(req.body?.email || "").trim().toLowerCase();
        const pending = email ? await PendingRegistration.findOne({ where: { email } }) : null;
        if (!pending) {
            return res.status(400).json({ success: false, message: "No sign-up is waiting for this email. Please fill in the sign-up form again." });
        }
        return startPendingRegistration(req, res, JSON.parse(pending.data));
    } catch (error) {
        console.error("RESEND SIGN-UP CODE ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to send a new code right now." });
    }
};
