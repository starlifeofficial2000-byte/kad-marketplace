const express = require("express");

const auth = require("../middleware/auth");
const admin = require("../middleware/admin");
const verificationUpload = require("../middleware/verificationUpload");
const controller = require("../controllers/sellerVerificationController");

/* Seller side: mounted at /api/verification */
const sellerRouter = express.Router();

sellerRouter.get("/me", auth, controller.getMyVerification);
sellerRouter.post("/", auth, verificationUpload, controller.submitVerification);

/* Admin side: mounted at /api/admin/verifications */
const adminRouter = express.Router();

adminRouter.use(auth, admin);
adminRouter.get("/", controller.listVerifications);
adminRouter.get("/:id/file/:field", controller.getVerificationFile);
adminRouter.put("/:id/approve", controller.approveVerification);
adminRouter.put("/:id/reject", controller.rejectVerification);
adminRouter.put("/:id/revoke", controller.revokeVerification);

module.exports = { sellerRouter, adminRouter };
