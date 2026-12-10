const { Op } = require("sequelize");

const SellerVerification = require("../models/SellerVerification");
const Store = require("../models/Store");
const User = require("../models/User");
const Notification = require("../models/Notification");
const createAuditLog = require("../utils/auditLogger");
const { savePrivateFile, getPrivateFile, deletePrivateFile } = require("../services/privateFileService");

const FILE_FIELDS = {
    idFront: "idFrontKey",
    idBack: "idBackKey",
    selfie: "selfieKey",
    businessDoc: "businessDocKey"
};

const GHANA_CARD = /^GHA-\d{9}-\d$/;

const normalizeCard = (value) => String(value || "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/^GHA(\d)/, "GHA-$1")
    .replace(/^(GHA-\d{9})(\d)$/, "$1-$2");

/* Strip storage keys before sending a request to the browser. */
const publicView = (row) => {
    if (!row) return null;
    const item = typeof row.toJSON === "function" ? row.toJSON() : { ...row };
    const files = {};
    for (const [field, column] of Object.entries(FILE_FIELDS)) {
        files[field] = Boolean(item[column]);
        delete item[column];
    }
    return { ...item, files };
};

/* =========================================================
   SELLER: CURRENT STATUS
   GET /api/verification/me
========================================================= */

exports.getMyVerification = async (req, res) => {
    try {
        const [store, latest] = await Promise.all([
            Store.findOne({ where: { userId: req.user.id }, attributes: ["id", "storeName", "verified", "status"] }),
            SellerVerification.findOne({ where: { userId: req.user.id }, order: [["createdAt", "DESC"]] })
        ]);

        return res.json({
            success: true,
            store,
            verified: Boolean(store?.verified),
            verification: publicView(latest)
        });
    } catch (error) {
        console.error("GET MY VERIFICATION ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to load your verification status." });
    }
};

/* =========================================================
   SELLER: SUBMIT DOCUMENTS
   POST /api/verification   (multipart)
========================================================= */

exports.submitVerification = async (req, res) => {
    const savedKeys = [];

    try {
        const store = await Store.findOne({ where: { userId: req.user.id } });

        if (!store) {
            return res.status(400).json({ success: false, message: "Create your store before asking for verification." });
        }

        if (store.verified) {
            return res.status(400).json({ success: false, message: "Your store is already verified." });
        }

        const pending = await SellerVerification.findOne({ where: { userId: req.user.id, status: "Pending" } });

        if (pending) {
            return res.status(400).json({ success: false, message: "Your documents are already being reviewed." });
        }

        const fullName = String(req.body.fullName || "").trim().slice(0, 255);
        const ghanaCardNumber = normalizeCard(req.body.ghanaCardNumber);

        if (!fullName) {
            return res.status(400).json({ success: false, message: "Enter your full name as it appears on your Ghana Card." });
        }

        if (!GHANA_CARD.test(ghanaCardNumber)) {
            return res.status(400).json({ success: false, message: "Enter a valid Ghana Card number, for example GHA-123456789-0." });
        }

        const files = req.files || {};

        for (const required of ["idFront", "idBack", "selfie"]) {
            if (!files[required]?.[0]) {
                return res.status(400).json({ success: false, message: "Upload the front and back of your Ghana Card and a selfie holding it." });
            }
            if (files[required][0].mimetype === "application/pdf") {
                return res.status(400).json({ success: false, message: "Ghana Card and selfie must be photos (JPG, PNG or WEBP)." });
            }
        }

        const keys = {};

        for (const [field, column] of Object.entries(FILE_FIELDS)) {
            const file = files[field]?.[0];
            if (!file) continue;
            // eslint-disable-next-line no-await-in-loop
            keys[column] = await savePrivateFile(file, `verifications/${req.user.id}`);
            savedKeys.push(keys[column]);
        }

        const verification = await SellerVerification.create({
            userId: req.user.id,
            storeId: store.id,
            fullName,
            ghanaCardNumber,
            ...keys,
            status: "Pending"
        });

        return res.status(201).json({
            success: true,
            message: "Documents received. We will review them and notify you.",
            verification: publicView(verification)
        });
    } catch (error) {
        console.error("SUBMIT VERIFICATION ERROR:", error);
        await Promise.all(savedKeys.map(deletePrivateFile));
        return res.status(500).json({ success: false, message: "Unable to submit your documents. Please try again." });
    }
};

/* =========================================================
   ADMIN: LIST REQUESTS
   GET /api/admin/verifications?status=Pending
========================================================= */

exports.listVerifications = async (req, res) => {
    try {
        const status = String(req.query.status || "Pending");
        const where = ["Pending", "Approved", "Rejected"].includes(status) ? { status } : {};

        const rows = await SellerVerification.findAll({ where, order: [["createdAt", status === "Pending" ? "ASC" : "DESC"]], limit: 200 });

        const userIds = [...new Set(rows.map((row) => row.userId))];
        const storeIds = [...new Set(rows.map((row) => row.storeId))];

        const [users, stores, counts] = await Promise.all([
            userIds.length ? User.findAll({ where: { id: userIds }, attributes: ["id", "name", "email", "phone", "ghanaCard", "createdAt"] }) : [],
            storeIds.length ? Store.findAll({ where: { id: storeIds }, attributes: ["id", "storeName", "storeSlug", "status", "verified", "region", "city"] }) : [],
            Promise.all(["Pending", "Approved", "Rejected"].map((value) => SellerVerification.count({ where: { status: value } })))
        ]);

        const userMap = new Map(users.map((user) => [user.id, user.toJSON()]));
        const storeMap = new Map(stores.map((store) => [store.id, store.toJSON()]));

        const verifications = await Promise.all(rows.map(async (row) => ({
            ...publicView(row),
            user: userMap.get(row.userId) || null,
            store: storeMap.get(row.storeId) || null,
            // Same Ghana Card used by another account is a red flag.
            duplicateCardCount: await SellerVerification.count({
                where: { ghanaCardNumber: row.ghanaCardNumber, userId: { [Op.ne]: row.userId } }
            })
        })));

        return res.json({
            success: true,
            verifications,
            counts: { pending: counts[0], approved: counts[1], rejected: counts[2] }
        });
    } catch (error) {
        console.error("LIST VERIFICATIONS ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to load verification requests." });
    }
};

/* =========================================================
   ADMIN: VIEW A DOCUMENT
   GET /api/admin/verifications/:id/file/:field
========================================================= */

exports.getVerificationFile = async (req, res) => {
    try {
        const column = FILE_FIELDS[req.params.field];

        if (!column) {
            return res.status(400).json({ success: false, message: "Unknown document." });
        }

        const row = await SellerVerification.findByPk(req.params.id);

        if (!row || !row[column]) {
            return res.status(404).json({ success: false, message: "Document not found." });
        }

        const file = await getPrivateFile(row[column]);

        res.setHeader("Content-Type", file.contentType);
        res.setHeader("Cache-Control", "private, no-store");
        if (file.contentLength) res.setHeader("Content-Length", file.contentLength);

        file.body.on("error", () => res.end());
        return file.body.pipe(res);
    } catch (error) {
        console.error("GET VERIFICATION FILE ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to load this document." });
    }
};

/* =========================================================
   ADMIN: APPROVE / REJECT / REVOKE
========================================================= */

exports.approveVerification = async (req, res) => {
    try {
        const row = await SellerVerification.findByPk(req.params.id);

        if (!row) return res.status(404).json({ success: false, message: "Request not found." });
        if (row.status !== "Pending") return res.status(400).json({ success: false, message: "This request has already been reviewed." });

        const store = await Store.findByPk(row.storeId);

        if (!store) return res.status(404).json({ success: false, message: "The seller's store no longer exists." });

        store.verified = true;
        if (store.status === "Pending") store.status = "Active";
        await store.save();

        await row.update({ status: "Approved", rejectionReason: null, reviewedBy: req.user.id, reviewedAt: new Date() });

        await User.update({ ghanaCard: row.ghanaCardNumber }, { where: { id: row.userId } });

        await Notification.create({
            userId: row.userId,
            title: "Your store is verified",
            message: `Congratulations! "${store.storeName}" now shows the verified badge.`,
            type: "Store",
            link: "/dashboard",
            isRead: false
        });

        await createAuditLog(req.user.id, "SELLER_VERIFIED", `Approved verification #${row.id} for store "${store.storeName}"`, req);

        return res.json({ success: true, message: "Seller verified." });
    } catch (error) {
        console.error("APPROVE VERIFICATION ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to approve this request." });
    }
};

exports.rejectVerification = async (req, res) => {
    try {
        const row = await SellerVerification.findByPk(req.params.id);
        const reason = String(req.body.reason || "").trim().slice(0, 1000);

        if (!row) return res.status(404).json({ success: false, message: "Request not found." });
        if (row.status !== "Pending") return res.status(400).json({ success: false, message: "This request has already been reviewed." });
        if (!reason) return res.status(400).json({ success: false, message: "Tell the seller why the request was rejected." });

        await row.update({ status: "Rejected", rejectionReason: reason, reviewedBy: req.user.id, reviewedAt: new Date() });

        await Notification.create({
            userId: row.userId,
            title: "Verification not approved",
            message: `Your verification request was not approved. Reason: ${reason}. You can submit new documents from your dashboard.`,
            type: "Store",
            link: "/dashboard",
            isRead: false
        });

        await createAuditLog(req.user.id, "SELLER_VERIFICATION_REJECTED", `Rejected verification #${row.id}: ${reason}`, req);

        return res.json({ success: true, message: "Request rejected and seller notified." });
    } catch (error) {
        console.error("REJECT VERIFICATION ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to reject this request." });
    }
};

exports.revokeVerification = async (req, res) => {
    try {
        const row = await SellerVerification.findByPk(req.params.id);
        const reason = String(req.body.reason || "").trim().slice(0, 1000);

        if (!row) return res.status(404).json({ success: false, message: "Request not found." });
        if (row.status !== "Approved") return res.status(400).json({ success: false, message: "Only approved sellers can be un-verified." });
        if (!reason) return res.status(400).json({ success: false, message: "Give a reason for removing the badge." });

        const store = await Store.findByPk(row.storeId);

        if (store) {
            store.verified = false;
            await store.save();
        }

        await row.update({ status: "Rejected", rejectionReason: reason, reviewedBy: req.user.id, reviewedAt: new Date() });

        await Notification.create({
            userId: row.userId,
            title: "Verified badge removed",
            message: `Your store's verified badge was removed. Reason: ${reason}`,
            type: "Store",
            link: "/support",
            isRead: false
        });

        await createAuditLog(req.user.id, "SELLER_VERIFICATION_REVOKED", `Revoked verification #${row.id}: ${reason}`, req);

        return res.json({ success: true, message: "Verified badge removed." });
    } catch (error) {
        console.error("REVOKE VERIFICATION ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to remove the badge." });
    }
};
