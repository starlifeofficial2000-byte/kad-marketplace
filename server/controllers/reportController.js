const Report = require("../models/Report");
const Product = require("../models/Product");
const User = require("../models/User");

/* ==========================================
   CREATE REPORT
========================================== */

exports.createReport = async (req, res) => {

    try {

        const { productId, reason, description } = req.body;
        if (!req.user?.id) return res.status(401).json({ success: false, message: "Authentication required." });
        if (!productId || !reason) return res.status(400).json({ success: false, message: "Product and report reason are required." });

        const report = await Report.create({

            userId: req.user.id,

            productId,

            reason,

            description,

            status: "Pending"

        });

        res.status(201).json({

            success: true,

            report

        });

    }

    catch(error){

        res.status(500).json({

            success:false,

            message:error.message

        });

    }

};
/* ==========================================
   ADMIN: LIST REPORTS
   Includes the reported product, the person who
   reported it, and the seller and store behind it.
========================================== */

const Store = require("../models/Store");
const Notification = require("../models/Notification");
const createAuditLog = require("../utils/auditLogger");

const toJSON = (row) => (row && typeof row.toJSON === "function" ? row.toJSON() : row);

exports.getAllReports = async (req, res) => {

    try {

        const where = {};
        const status = String(req.query.status || "").trim();

        if (["Pending", "Resolved"].includes(status)) {
            where.status = status;
        }

        const rows = await Report.findAll({ where, order: [["createdAt", "DESC"]] });

        const reports = await Promise.all(rows.map(async (row) => {

            const item = row.toJSON();

            const [product, user] = await Promise.all([
                Product.findByPk(item.productId, {
                    attributes: ["id", "title", "price", "images", "location", "status", "userId", "rejectionReason"]
                }),
                User.findByPk(item.userId, { attributes: ["id", "name", "email", "phone"] })
            ]);

            let seller = null;
            let store = null;

            if (product?.userId) {
                [seller, store] = await Promise.all([
                    User.findByPk(product.userId, { attributes: ["id", "name", "email", "phone", "status"] }),
                    Store.findOne({
                        where: { userId: product.userId },
                        attributes: ["id", "storeName", "storeSlug", "status", "verified"]
                    })
                ]);
            }

            const otherReports = product
                ? await Report.count({ where: { productId: product.id } })
                : 0;

            return {
                ...item,
                Product: toJSON(product),
                User: toJSON(user),
                Seller: toJSON(seller),
                Store: toJSON(store),
                reportCount: otherReports
            };

        }));

        const [pending, resolved] = await Promise.all([
            Report.count({ where: { status: "Pending" } }),
            Report.count({ where: { status: "Resolved" } })
        ]);

        return res.json({ success: true, reports, counts: { pending, resolved } });

    }

    catch (error) {

        console.error("ADMIN GET REPORTS ERROR:", error);

        return res.status(500).json({ success: false, message: "Unable to load reports." });

    }

};

/* ==========================================
   ADMIN: SIMPLE STATUS CHANGE (kept for older clients)
========================================== */

exports.updateReport = async (req, res) => {

    try {

        const row = await Report.findByPk(req.params.id);

        if (!row) return res.status(404).json({ success: false, message: "Report not found." });

        const status = String(req.body.status || "Resolved");

        if (!["Pending", "Resolved"].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid report status." });
        }

        row.status = status;

        if (status === "Resolved") {
            row.resolvedBy = req.user.id;
            row.resolvedAt = new Date();
            row.actionTaken = row.actionTaken || "dismissed";
        }

        await row.save();

        return res.json({ success: true, report: row });

    }

    catch (error) {

        console.error("ADMIN UPDATE REPORT ERROR:", error);

        return res.status(500).json({ success: false, message: "Unable to update report." });

    }

};

/* ==========================================
   ADMIN: ACT ON A REPORT
   action: dismiss | hide_listing | warn_seller | suspend_store | reopen
========================================== */

const REPORT_ACTIONS = ["dismiss", "hide_listing", "warn_seller", "suspend_store", "reopen"];

exports.takeAction = async (req, res) => {

    try {

        const report = await Report.findByPk(req.params.id);

        if (!report) return res.status(404).json({ success: false, message: "Report not found." });

        const action = String(req.body.action || "").trim();
        const note = String(req.body.note || "").trim().slice(0, 1000);

        if (!REPORT_ACTIONS.includes(action)) {
            return res.status(400).json({ success: false, message: "Unknown action." });
        }

        if (action === "reopen") {

            report.status = "Pending";
            report.actionTaken = null;
            report.resolvedBy = null;
            report.resolvedAt = null;
            await report.save();

            await createAuditLog(req.user.id, "REPORT_REOPENED", `Reopened report #${report.id}`, req);

            return res.json({ success: true, message: "Report reopened.", report });

        }

        const product = await Product.findByPk(report.productId);
        const sellerId = product?.userId || null;
        let message = "Report resolved.";

        if (action === "hide_listing") {

            if (!product) {
                return res.status(404).json({ success: false, message: "The reported product no longer exists." });
            }

            product.status = "Rejected";
            product.rejectionReason = note || `Removed after a buyer report: ${report.reason}`;
            await product.save();

            await Notification.create({
                userId: sellerId,
                title: "Your listing was removed",
                message: `"${product.title}" was taken down after a report. Reason: ${product.rejectionReason}`,
                type: "Product",
                link: "/dashboard",
                isRead: false
            });

            message = "Listing hidden and seller notified.";

        }

        if (action === "warn_seller") {

            if (!sellerId) {
                return res.status(404).json({ success: false, message: "No seller found for this product." });
            }

            await Notification.create({
                userId: sellerId,
                title: "Warning from KAD Marketplace",
                message: note || `Your listing "${product.title}" was reported for: ${report.reason}. Please review it and follow the marketplace rules, or your store may be suspended.`,
                type: "System",
                link: "/dashboard",
                isRead: false
            });

            message = "Warning sent to the seller.";

        }

        if (action === "suspend_store") {

            const store = sellerId ? await Store.findOne({ where: { userId: sellerId } }) : null;

            if (!store) {
                return res.status(404).json({ success: false, message: "This seller has no store to suspend." });
            }

            store.status = "Suspended";
            await store.save();

            await Notification.create({
                userId: sellerId,
                title: "Your store has been suspended",
                message: note || `Your store "${store.storeName}" was suspended after reports from buyers. Contact support to appeal.`,
                type: "Store",
                link: "/support",
                isRead: false
            });

            message = "Store suspended and seller notified.";

        }

        /*
         * Resolve this report. When the listing is hidden or the store
         * suspended, other open reports on the same product are settled too.
         */
        const resolution = {
            status: "Resolved",
            actionTaken: action === "dismiss" ? "dismissed" : action,
            adminNote: note || null,
            resolvedBy: req.user.id,
            resolvedAt: new Date()
        };

        if (["hide_listing", "suspend_store"].includes(action)) {
            await Report.update(resolution, { where: { productId: report.productId, status: "Pending" } });
        }

        await report.update(resolution);

        await createAuditLog(
            req.user.id,
            `REPORT_${resolution.actionTaken.toUpperCase()}`,
            `Report #${report.id} on product #${report.productId}: ${resolution.actionTaken}${note ? ` (${note})` : ""}`,
            req
        );

        return res.json({ success: true, message, report });

    }

    catch (error) {

        console.error("ADMIN REPORT ACTION ERROR:", error);

        return res.status(500).json({ success: false, message: "Unable to complete this action." });

    }

};

exports.deleteReport = async (req, res) => {

    try {

        const row = await Report.findByPk(req.params.id);

        if (!row) return res.status(404).json({ success: false, message: "Report not found." });

        await row.destroy();

        await createAuditLog(req.user.id, "REPORT_DELETED", `Deleted report #${req.params.id}`, req);

        return res.json({ success: true, message: "Report deleted." });

    }

    catch (error) {

        console.error("ADMIN DELETE REPORT ERROR:", error);

        return res.status(500).json({ success: false, message: "Unable to delete report." });

    }

};
