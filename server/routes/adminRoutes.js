const express = require("express");

const router = express.Router();

/* =========================================================
   MIDDLEWARE
========================================================= */

const auth = require("../middleware/auth");

const admin = require("../middleware/admin");

const checkPermission = require(
    "../middleware/checkPermission"
);

/* main super admin protection + role change codes */
const {
    protectOwner,
    blockSuperRoleAssignment
} = require("../services/superAdmin");

const {
    requireRoleOtp
} = require("../services/adminAccess");

const {
    adminLimiter
} = require("../middleware/rateLimiter");


/* =========================================================
   CONTROLLERS
========================================================= */

const adminController = require(
    "../controllers/adminController"
);

const adminDashboardController = require(
    "../controllers/adminDashboardController"
);

const adminUserController = require(
    "../controllers/adminUserController"
);

const adminStoreController = require(
    "../controllers/adminStoreController"
);

const userController = require(
    "../controllers/userController"
);


/* =========================================================
   CONTROLLER SAFETY CHECK
========================================================= */

const controllerHandler = (controller, name) => {

    if (typeof controller !== "function") {

        console.error(
            `ADMIN ROUTE ERROR: ${name} is not a function`
        );

        return (req, res) => {

            return res.status(501).json({

                success: false,

                message:
                    `${name} controller is not implemented.`

            });

        };

    }

    return controller;

};


/* =========================================================
   CONTROLLER HANDLERS
========================================================= */

const dashboard =
    controllerHandler(
        adminController.dashboard,
        "adminController.dashboard"
    );

const getStats =
    controllerHandler(
        adminDashboardController.getStats,
        "adminDashboardController.getStats"
    );

const getRevenue =
    controllerHandler(
        adminDashboardController.getRevenue,
        "adminDashboardController.getRevenue"
    );

const getRevenueChart =
    controllerHandler(
        adminDashboardController.getRevenueChart,
        "adminDashboardController.getRevenueChart"
    );

const getAdminActivitySummary =
    controllerHandler(
        adminController.getAdminActivitySummary,
        "adminController.getAdminActivitySummary"
    );

const testAuditLog =
    controllerHandler(
        adminController.testAuditLog,
        "adminController.testAuditLog"
    );

const getAuditLogs =
    controllerHandler(
        adminController.getAuditLogs,
        "adminController.getAuditLogs"
    );

const getLoginHistory =
    controllerHandler(
        adminController.getLoginHistory,
        "adminController.getLoginHistory"
    );


/* =========================================================
   USER CONTROLLER HANDLERS
========================================================= */

const getUsers =
    controllerHandler(
        adminUserController.getUsers,
        "adminUserController.getUsers"
    );

const getUser =
    controllerHandler(
        adminUserController.getUser,
        "adminUserController.getUser"
    );

const blockUser =
    controllerHandler(
        adminUserController.blockUser,
        "adminUserController.blockUser"
    );

const unblockUser =
    controllerHandler(
        adminUserController.unblockUser,
        "adminUserController.unblockUser"
    );

const makeAdmin =
    controllerHandler(
        adminUserController.makeAdmin,
        "adminUserController.makeAdmin"
    );

const removeAdmin =
    controllerHandler(
        adminUserController.removeAdmin,
        "adminUserController.removeAdmin"
    );

const deleteUser =
    controllerHandler(
        adminUserController.deleteUser,
        "adminUserController.deleteUser"
    );


/* =========================================================
   STORE CONTROLLER HANDLERS
========================================================= */

const getStores =
    controllerHandler(
        adminStoreController.getStores,
        "adminStoreController.getStores"
    );

const verifyStore =
    controllerHandler(
        adminStoreController.verifyStore,
        "adminStoreController.verifyStore"
    );

const suspendStore =
    controllerHandler(
        adminStoreController.suspendStore,
        "adminStoreController.suspendStore"
    );

const activateStore =
    controllerHandler(
        adminStoreController.activateStore,
        "adminStoreController.activateStore"
    );

const deleteStore =
    controllerHandler(
        adminStoreController.deleteStore,
        "adminStoreController.deleteStore"
    );


/* =========================================================
   USER ROLE CONTROLLER
========================================================= */

const changeUserRole =
    controllerHandler(
        userController.changeUserRole,
        "userController.changeUserRole"
    );


/* =========================================================
   RATE LIMITER
========================================================= */

if (typeof adminLimiter === "function") {

    router.use(adminLimiter);

} else {

    console.warn(
        "ADMIN ROUTES WARNING: adminLimiter is not available."
    );

}


/* =========================================================
   ADMIN DASHBOARD
========================================================= */

/*
    GET /api/admin/dashboard
*/

router.get(
    "/dashboard",
    auth,
    admin,
    dashboard
);


/* =========================================================
   DASHBOARD STATISTICS
========================================================= */

/*
    GET /api/admin/stats

    Requires:
    view_analytics

    IMPORTANT:
    Do NOT use admin middleware here.

    Permission middleware handles access.
*/

router.get(
    "/stats",
    auth,
    checkPermission("view_analytics"),
    getStats
);


/* =========================================================
   REVENUE
========================================================= */

/*
    GET /api/admin/revenue

    Requires:
    view_analytics
*/

router.get(
    "/revenue",
    auth,
    checkPermission("view_analytics"),
    getRevenue
);


/* =========================================================
   REVENUE CHART
========================================================= */

/*
    GET /api/admin/revenue/chart

    Requires:
    view_analytics
*/

router.get(
    "/revenue/chart",
    auth,
    checkPermission("view_analytics"),
    getRevenueChart
);


/* =========================================================
   SECURITY / ACTIVITY SUMMARY
========================================================= */

/*
    GET /api/admin/activity-summary

    Requires:
    view_audit_logs
*/

router.get(
    "/recent-activity",
    auth,
    checkPermission("view_analytics"),
    controllerHandler(
        adminDashboardController.getRecentActivity,
        "adminDashboardController.getRecentActivity"
    )
);

router.get(
    "/activity-summary",
    auth,
    checkPermission("view_audit_logs"),
    getAdminActivitySummary
);


/* =========================================================
   TEST AUDIT
========================================================= */

/*
    POST /api/admin/test-audit

    Administrator only
*/

router.post(
    "/test-audit",
    auth,
    admin,
    testAuditLog
);


/* =========================================================
   USER MANAGEMENT
========================================================= */

/*
    GET /api/admin/users

    Requires:
    manage_users
*/

router.get(
    "/users",
    auth,
    checkPermission("manage_users"),
    getUsers
);


/*
    GET /api/admin/users/:id

    Requires:
    manage_users
*/

router.get(
    "/users/:id",
    auth,
    checkPermission("manage_users"),
    getUser
);


/* =========================================================
   CHANGE USER ROLE
========================================================= */

/*
    PUT /api/admin/users/:id/role

    Requires:
    manage_roles
*/

router.put(
    "/users/:id/role",
    auth,
    protectOwner("change the role of"),
    checkPermission("manage_roles"),
    blockSuperRoleAssignment,
    requireRoleOtp,
    changeUserRole
);


/* =========================================================
   BLOCK USER
========================================================= */

router.put(
    "/users/:id/block",
    auth,
    protectOwner("block"),
    checkPermission("manage_users"),
    blockUser
);


/* =========================================================
   UNBLOCK USER
========================================================= */

router.put(
    "/users/:id/unblock",
    auth,
    checkPermission("manage_users"),
    unblockUser
);


/* =========================================================
   MAKE USER ADMIN
========================================================= */

router.put(
    "/users/:id/admin",
    auth,
    protectOwner("change the role of"),
    checkPermission("manage_roles"),
    requireRoleOtp,
    makeAdmin
);


/* =========================================================
   REMOVE ADMIN
========================================================= */

router.put(
    "/users/:id/remove-admin",
    auth,
    protectOwner("remove the admin role of"),
    checkPermission("manage_roles"),
    requireRoleOtp,
    removeAdmin
);


/* =========================================================
   DELETE USER
========================================================= */

router.delete(
    "/users/:id",
    auth,
    protectOwner("delete"),
    checkPermission("manage_users"),
    deleteUser
);


/* =========================================================
   STORE MANAGEMENT
========================================================= */

/*
    GET /api/admin/stores
*/

router.get(
    "/stores",
    auth,
    checkPermission("manage_stores"),
    getStores
);


/*
    PUT /api/admin/stores/:id/verify
*/

router.put(
    "/stores/:id/verify",
    auth,
    checkPermission("manage_stores"),
    verifyStore
);


/*
    PUT /api/admin/stores/:id/suspend
*/

router.put(
    "/stores/:id/suspend",
    auth,
    checkPermission("manage_stores"),
    suspendStore
);


/*
    PUT /api/admin/stores/:id/activate
*/

router.put(
    "/stores/:id/activate",
    auth,
    checkPermission("manage_stores"),
    activateStore
);


/*
    DELETE /api/admin/stores/:id
*/

router.delete(
    "/stores/:id",
    auth,
    checkPermission("manage_stores"),
    deleteStore
);


/* =========================================================
   AUDIT LOGS
========================================================= */

/*
    GET /api/admin/audit-logs

    Requires:
    view_audit_logs
*/

router.get(
    "/audit-logs",
    auth,
    checkPermission("view_audit_logs"),
    getAuditLogs
);


/* =========================================================
   LOGIN HISTORY
========================================================= */

/*
    GET /api/admin/login-history

    Requires:
    view_login_history
*/

router.get(
    "/login-history",
    auth,
    checkPermission("view_login_history"),
    getLoginHistory
);


/* =========================================================
   EXPORT
========================================================= */

/* ==========================================
   PLANS & PRICES
   Give a plan without payment; edit promotion prices
========================================== */

const adminPlanGrantController = require(
    "../controllers/adminPlanGrantController"
);

router.get("/plan-grants", auth, checkPermission("manage_subscriptions"), adminPlanGrantController.overview);
router.get("/plan-grants/users", auth, checkPermission("manage_subscriptions"), adminPlanGrantController.searchUsers);
router.post("/plan-grants", auth, checkPermission("manage_subscriptions"), adminPlanGrantController.grant);
router.put("/plan-grants/:id/end", auth, checkPermission("manage_subscriptions"), adminPlanGrantController.end);
router.get("/promotion-prices", auth, checkPermission("manage_subscriptions"), adminPlanGrantController.getPrices);
router.put("/promotion-prices", auth, checkPermission("manage_subscriptions"), adminPlanGrantController.updatePrices);





/* ==========================================
   BLOCKED IP ADDRESSES
========================================== */

const adminBlockedIpController = require(
    "../controllers/adminBlockedIpController"
);

router.get("/blocked-ips", auth, checkPermission("manage_security"), adminBlockedIpController.overview);
router.post("/blocked-ips", auth, checkPermission("manage_security"), adminBlockedIpController.block);
router.delete("/blocked-ips/:id", auth, checkPermission("manage_security"), adminBlockedIpController.unblock);

module.exports = router;
