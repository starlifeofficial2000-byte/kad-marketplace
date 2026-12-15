const express = require("express");
const rateLimit = require("express-rate-limit");

const router = express.Router();

const authController =
    require("../controllers/authController");

const auth =
    require("../middleware/auth");

/* =====================================================
   RATE LIMITS (per IP address)
   These sit on top of the 3-failed-attempts IP block.
===================================================== */

const limiter = (windowMinutes, max, message) =>
    rateLimit({
        windowMs: windowMinutes * 60 * 1000,
        max,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, message }
    });

const loginLimiter =
    limiter(15, 10, "Too many sign-in attempts. Please wait 15 minutes and try again.");

const codeLimiter =
    limiter(15, 10, "Too many code attempts. Please wait 15 minutes and try again.");

const emailLimiter =
    limiter(60, 5, "Too many emails requested. Please wait an hour and try again.");

const registerLimiter =
    limiter(60, 5, "Too many sign-up attempts. Please try again later.");

/* =====================================================
   AUTHENTICATION
===================================================== */

router.post(
    "/register",
    registerLimiter,
    authController.register
);

/* sign-up code: account is created only after this */
router.post(
    "/register/verify",
    codeLimiter,
    authController.verifyRegistration
);

router.post(
    "/register/resend",
    emailLimiter,
    authController.resendRegistrationCode
);

router.post(
    "/login",
    loginLimiter,
    authController.login
);

/* =====================================================
   EMAIL CONFIRMATION
===================================================== */

router.post(
    "/verify-email",
    codeLimiter,
    authController.verifyEmail
);

router.post(
    "/resend-verification",
    emailLimiter,
    authController.resendVerification
);

/* =====================================================
   TWO FACTOR AUTHENTICATION
===================================================== */

router.post(
    "/verify-login-otp",
    codeLimiter,
    authController.verifyLoginOTP
);

router.post(
    "/resend-login-otp",
    emailLimiter,
    authController.resendLoginOTP
);

/* =====================================================
   PASSWORD RESET
===================================================== */

router.post(
    "/forgot-password",
    emailLimiter,
    authController.forgotPassword
);

router.post(
    "/verify-reset-otp",
    codeLimiter,
    authController.verifyResetOTP
);

router.post(
    "/reset-password",
    codeLimiter,
    authController.resetPassword
);

/* =====================================================
   CURRENT USER
===================================================== */

router.get(
    "/me",
    auth,
    authController.getCurrentUser
);

module.exports = router;
