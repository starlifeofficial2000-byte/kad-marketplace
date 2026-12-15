const express = require("express");

const router = express.Router();

const auth = require("../middleware/auth");
const permission = require("../middleware/permission");
const { requireRoleOtp } = require("../services/adminAccess");

const permissionController = require("../controllers/permissionController");

/* ==========================================
   GET ALL PERMISSIONS
========================================== */

router.get(

    "/",

    auth,

    permission("manage_permissions"),

    permissionController.getPermissions

);

/* ==========================================
   CREATE PERMISSION
========================================== */

router.post(

    "/",

    auth,

    permission("manage_permissions"),
    requireRoleOtp,
    permissionController.createPermission

);

/* ==========================================
   UPDATE PERMISSION
========================================== */

router.put(

    "/:id",

    auth,

    permission("manage_permissions"),
    requireRoleOtp,
    permissionController.updatePermission

);

/* ==========================================
   DELETE PERMISSION
========================================== */

router.delete(

    "/:id",

    auth,

    permission("manage_permissions"),
    requireRoleOtp,
    permissionController.deletePermission

);

module.exports = router;