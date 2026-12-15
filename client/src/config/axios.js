import axios from "axios";

/*
=========================================================
KAD MARKETPLACE
CENTRAL API CLIENT
=========================================================
*/

/* =====================================================
   ENVIRONMENT
===================================================== */
import SERVER_URL from "./server";
import { askForCode } from "../utils/securityPrompt";
const API_URL = `${SERVER_URL}/api`;

/* =====================================================
   DEVELOPMENT DEBUG
===================================================== */

if (import.meta.env.DEV) {

    console.log(
        "========================================"
    );

    console.log(
        "🔧 KAD MARKETPLACE API CONFIG"
    );

    console.log(
        "========================================"
    );

    console.log(
        "Environment:",
        import.meta.env.MODE
    );

    console.log(
        "API Server:",
        SERVER_URL
    );

    console.log(
        "API Base URL:",
        API_URL
    );

    console.log(
        "========================================"
    );
}


/* =====================================================
   SECURITY HEADERS
   - X-Admin-Code: pass from the admin access code (this tab only)
   - X-Role-OTP: code emailed to the super admin for role changes
===================================================== */

const ADMIN_CODE_KEY = "kad_admin_code";

const roleOtp = {
    code: null,
    until: 0,
    sentAt: 0,
    asking: null
};

const describeRequest = (config) => {
    const method = String(config?.method || "").toUpperCase();
    const url = String(config?.url || "");
    if (/\/role$/.test(url)) return "change a user's role";
    if (/\/remove-admin$/.test(url)) return "remove a user's admin role";
    if (/\/admin$/.test(url)) return "make a user an admin";
    if (/\/permissions$/.test(url)) return "change a role's permissions";
    if (url.startsWith("/roles")) return method === "DELETE" ? "delete a role" : method === "POST" ? "create a role" : "edit a role";
    if (url.startsWith("/permissions")) return method === "DELETE" ? "delete a permission" : method === "POST" ? "create a permission" : "edit a permission";
    return `${method} ${url}`;
};

/* =====================================================
   CREATE AXIOS INSTANCE
===================================================== */

const api = axios.create({

    baseURL: API_URL,

    timeout: 30000,

    headers: {
        Accept:
            "application/json"
    }

});


/* =====================================================
   REQUEST INTERCEPTOR
===================================================== */

api.interceptors.request.use(

    (config) => {

        /*
        =================================================
        JWT AUTHENTICATION
        =================================================
        */

        const token =
            localStorage.getItem(
                "token"
            );


        if (token) {

            config.headers =
                config.headers || {};

            config.headers.Authorization =
                `Bearer ${token}`;
        }

        /*
        =================================================
        ADMIN ACCESS CODE PASS + ROLE CHANGE CODE
        =================================================
        */

        const adminCode =
            sessionStorage.getItem(ADMIN_CODE_KEY);

        if (adminCode) {
            config.headers =
                config.headers || {};
            config.headers["X-Admin-Code"] =
                adminCode;
        }

        if (
            roleOtp.code &&
            Date.now() < roleOtp.until &&
            !config.headers?.["X-Role-OTP"]
        ) {
            config.headers =
                config.headers || {};
            config.headers["X-Role-OTP"] =
                roleOtp.code;
        }


        /*
        =================================================
        CONTENT TYPE
        =================================================
        */

        /*
         * Axios/browser must generate the
         * multipart boundary automatically
         * for FormData.
         */

        if (
            typeof FormData !==
                "undefined" &&
            config.data instanceof
                FormData
        ) {

            if (
                config.headers
            ) {

                delete config.headers[
                    "Content-Type"
                ];

                delete config.headers[
                    "content-type"
                ];
            }

        } else {

            config.headers =
                config.headers || {};

            /*
             * Only set JSON automatically
             * when the caller has not supplied
             * another content type.
             */

            if (
                !config.headers[
                    "Content-Type"
                ] &&
                !config.headers[
                    "content-type"
                ]
            ) {

                config.headers[
                    "Content-Type"
                ] =
                    "application/json";
            }
        }


        /*
        =================================================
        DEVELOPMENT REQUEST LOG
        =================================================
        */

        if (import.meta.env.DEV) {

            console.log(
                "➡️ API REQUEST",
                {
                    method:
                        config.method
                            ?.toUpperCase(),

                    url:
                        config.url,

                    fullURL:
                        `${config.baseURL || ""}${config.url || ""}`,

                    hasToken:
                        Boolean(token),

                    isFormData:
                        typeof FormData !==
                            "undefined" &&
                        config.data instanceof
                            FormData
                }
            );
        }


        return config;
    },


    (error) => {

        console.error(
            "❌ API REQUEST SETUP ERROR:",
            error
        );

        return Promise.reject(
            error
        );
    }
);


/* =====================================================
   RESPONSE INTERCEPTOR
===================================================== */

api.interceptors.response.use(

    (response) => {

        /*
        =================================================
        DEVELOPMENT RESPONSE LOG
        =================================================
        */

        if (import.meta.env.DEV) {

            console.log(
                "⬅️ API RESPONSE",
                {
                    status:
                        response.status,

                    method:
                        response.config
                            ?.method
                            ?.toUpperCase(),

                    url:
                        response.config
                            ?.url
                }
            );
        }


        return response;
    },


    (error) => {

        const status =
            error.response?.status;

        const responseData =
            error.response?.data;

        const requestConfig =
            error.config;

        const errorCode =
            responseData?.code;

        /*
        =================================================
        ADMIN ACCESS CODE NEEDED
        =================================================
        */

        if (
            status === 403 &&
            errorCode === "ADMIN_CODE_REQUIRED"
        ) {
            sessionStorage.removeItem(ADMIN_CODE_KEY);
            window.dispatchEvent(
                new Event("kad:admin-code-required")
            );
        }

        /*
        =================================================
        SIGNED OUT BY THE SERVER
        =================================================
        */

        if (
            status === 401 &&
            (errorCode === "ACCOUNT_REMOVED" ||
                errorCode === "SESSION_ENDED")
        ) {
            localStorage.removeItem("token");
            localStorage.removeItem("user");
            sessionStorage.removeItem(ADMIN_CODE_KEY);

            if (!window.location.pathname.startsWith("/login")) {
                window.location.assign("/login");
            }
        }

        /*
        =================================================
        ROLE CHANGE NEEDS THE SUPER ADMIN'S EMAILED CODE
        =================================================
        */

        if (
            status === 428 &&
            requestConfig &&
            (errorCode === "ROLE_OTP_REQUIRED" ||
                errorCode === "ROLE_OTP_INVALID") &&
            (requestConfig._roleOtpTries || 0) < 3
        ) {
            return (async () => {
                if (!roleOtp.asking) {
                    roleOtp.asking = (async () => {
                        roleOtp.code = null;

                        const needNewCode =
                            errorCode === "ROLE_OTP_REQUIRED" ||
                            Date.now() - roleOtp.sentAt > 9 * 60 * 1000;

                        let note = responseData?.message || "";

                        if (needNewCode) {
                            try {
                                const sent = await api.post(
                                    "/admin-access/role-otp",
                                    { action: describeRequest(requestConfig) }
                                );
                                roleOtp.sentAt = Date.now();
                                note = sent.data?.message || "A code was sent to the super admin.";
                            } catch (sendError) {
                                if (sendError.response?.status !== 429) {
                                    window.alert(
                                        sendError.response?.data?.message ||
                                        "Could not send the role change code."
                                    );
                                    return null;
                                }
                                note = sendError.response?.data?.message || note;
                            }
                        }

                        const value = await askForCode({
                            title: "Super admin approval needed",
                            message: `${note} Enter the code from the super admin's email to continue.`
                        });

                        if (value) {
                            roleOtp.code = value;
                            roleOtp.until = Date.now() + 9 * 60 * 1000;
                        }

                        return value;
                    })().finally(() => {
                        roleOtp.asking = null;
                    });
                }

                const value = await roleOtp.asking;

                if (!value) {
                    return Promise.reject(error);
                }

                requestConfig._roleOtpTries =
                    (requestConfig._roleOtpTries || 0) + 1;
                requestConfig.headers =
                    requestConfig.headers || {};
                requestConfig.headers["X-Role-OTP"] =
                    value;

                return api(requestConfig);
            })();
        }


        /*
        =================================================
        401 UNAUTHORIZED
        =================================================
        */

        if (status === 401) {

            console.warn(
                "🔐 Authentication expired or invalid.",
                {
                    url:
                        requestConfig?.url,

                    message:
                        responseData?.message ||
                        "Unauthorized"
                }
            );


            /*
             * IMPORTANT:
             *
             * Do NOT automatically remove
             * the token here.
             *
             * Some endpoints can return 401
             * during temporary authentication
             * states such as:
             *
             * - login
             * - 2FA
             * - OTP verification
             * - password reset
             *
             * Individual authentication pages
             * should control logout/session
             * cleanup.
             */
        }


        /*
        =================================================
        403 FORBIDDEN
        =================================================
        */

        if (status === 403) {

            console.warn(
                "⛔ API FORBIDDEN:",
                {
                    url:
                        requestConfig?.url,

                    message:
                        responseData?.message ||
                        "Access denied"
                }
            );
        }


        /*
        =================================================
        404 NOT FOUND
        =================================================
        */

        if (status === 404) {

            console.error(
                "❌ API ROUTE NOT FOUND",
                {
                    method:
                        requestConfig
                            ?.method
                            ?.toUpperCase(),

                    baseURL:
                        requestConfig
                            ?.baseURL,

                    url:
                        requestConfig
                            ?.url,

                    fullURL:
                        `${requestConfig?.baseURL || ""}${requestConfig?.url || ""}`,

                    message:
                        responseData?.message ||
                        "Route not found"
                }
            );
        }


        /*
        =================================================
        409 CONFLICT
        =================================================
        */

        if (status === 409) {

            console.warn(
                "⚠️ API CONFLICT:",
                {
                    url:
                        requestConfig?.url,

                    message:
                        responseData?.message ||
                        "Request conflict"
                }
            );
        }


        /*
        =================================================
        422 VALIDATION ERROR
        =================================================
        */

        if (status === 422) {

            console.warn(
                "⚠️ API VALIDATION ERROR:",
                {
                    url:
                        requestConfig?.url,

                    message:
                        responseData?.message ||
                        "Validation failed",

                    errors:
                        responseData?.errors ||
                        responseData?.validationErrors ||
                        null
                }
            );
        }


        /*
        =================================================
        429 RATE LIMIT
        =================================================
        */

        if (status === 429) {

            console.warn(
                "🚦 API RATE LIMIT:",
                {
                    url:
                        requestConfig?.url,

                    message:
                        responseData?.message ||
                        "Too many requests"
                }
            );
        }


        /*
        =================================================
        500+ SERVER ERROR
        =================================================
        */

        if (
            typeof status === "number" &&
            status >= 500
        ) {

            console.error(
                "🔥 API SERVER ERROR",
                {
                    status,

                    method:
                        requestConfig
                            ?.method
                            ?.toUpperCase(),

                    url:
                        requestConfig
                            ?.url,

                    message:
                        responseData?.message ||
                        error.message
                }
            );
        }


        /*
        =================================================
        NETWORK ERROR
        =================================================
        */

        if (
            !error.response
        ) {

            console.error(
                "🌐 API NETWORK ERROR",
                {
                    message:
                        error.message,

                    code:
                        error.code,

                    url:
                        requestConfig?.url,

                    baseURL:
                        requestConfig?.baseURL
                }
            );
        }


        /*
        =================================================
        RETURN ORIGINAL AXIOS ERROR
        =================================================
        */

        return Promise.reject(
            error
        );
    }
);


/* =====================================================
   EXPORT
===================================================== */

export default api;