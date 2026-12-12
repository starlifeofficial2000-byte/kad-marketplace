/* =========================================================
   ADMIN DASHBOARD
   Real figures for the admin dashboard cards, revenue
   summary, revenue chart and recent activity feed.

   Revenue = successful subscription/other payments (Payments)
           + successful promotion payments (PromotionPayments)
========================================================= */

const { Op } = require("sequelize");

const {
    User,
    Product,
    Store,
    Payment,
    PromotionPayment,
    Report,
    SupportTicket,
    Advertisement
} = require("../models");

const SUCCESS = "Successful";

const startOfToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
};

const startOfMonth = () => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
};

const safe = async (promise, fallback = 0) => {
    try {
        return await promise;
    } catch (error) {
        console.error("ADMIN DASHBOARD QUERY ERROR:", error.message);
        return fallback;
    }
};

const sumRevenue = async (since) => {
    const where = { status: SUCCESS };

    if (since) {
        where.createdAt = { [Op.gte]: since };
    }

    const [payments, promotions] = await Promise.all([
        safe(Payment.sum("amount", { where })),
        safe(PromotionPayment.sum("amount", { where }))
    ]);

    return {
        payments: Number(payments || 0),
        promotions: Number(promotions || 0),
        total: Number(payments || 0) + Number(promotions || 0)
    };
};

/* GET /api/admin/stats */
exports.getStats = async (req, res) => {
    try {
        const [
            users,
            activeUsers,
            blockedUsers,
            products,
            stores,
            pending,
            reports,
            pendingReports,
            openTickets,
            pendingAds,
            today
        ] = await Promise.all([
            safe(User.count()),
            safe(User.count({ where: { status: "active" } })),
            safe(User.count({ where: { status: "blocked" } })),
            safe(Product.count({ where: { deleted: { [Op.not]: true } } })),
            safe(Store.count()),
            safe(Product.count({ where: { status: "Pending", deleted: { [Op.not]: true } } })),
            safe(Report.count()),
            safe(Report.count({ where: { status: "Pending" } })),
            safe(SupportTicket.count({ where: { status: { [Op.in]: ["Open", "Pending"] } } })),
            safe(Advertisement.count({ where: { status: "Pending" } })),
            sumRevenue(startOfToday())
        ]);

        return res.status(200).json({
            success: true,
            data: {
                users,
                activeUsers,
                blockedUsers,
                products,
                stores,
                pending,
                reports,
                pendingReports,
                openTickets,
                pendingAds,
                salesToday: today.total
            }
        });
    } catch (error) {
        console.error("GET ADMIN STATS ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to load dashboard statistics."
        });
    }
};

/* GET /api/admin/revenue */
exports.getRevenue = async (req, res) => {
    try {
        const [all, today, month, paymentCount, promotionCount] = await Promise.all([
            sumRevenue(null),
            sumRevenue(startOfToday()),
            sumRevenue(startOfMonth()),
            safe(Payment.count({ where: { status: SUCCESS } })),
            safe(PromotionPayment.count({ where: { status: SUCCESS } }))
        ]);

        return res.status(200).json({
            success: true,
            data: {
                totalRevenue: all.total,
                todayRevenue: today.total,
                monthRevenue: month.total,
                totalTransactions: paymentCount + promotionCount,
                subscriptionRevenue: all.payments,
                promotionRevenue: all.promotions
            }
        });
    } catch (error) {
        console.error("GET ADMIN REVENUE ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to load revenue."
        });
    }
};

/* GET /api/admin/revenue/chart  -> 12 monthly totals for the current year */
exports.getRevenueChart = async (req, res) => {
    try {
        const year = new Date().getFullYear();
        const where = {
            status: SUCCESS,
            createdAt: {
                [Op.gte]: new Date(year, 0, 1),
                [Op.lt]: new Date(year + 1, 0, 1)
            }
        };

        const [payments, promotions] = await Promise.all([
            safe(Payment.findAll({ where, attributes: ["amount", "createdAt"], raw: true }), []),
            safe(PromotionPayment.findAll({ where, attributes: ["amount", "createdAt"], raw: true }), [])
        ]);

        const months = Array(12).fill(0);

        [...payments, ...promotions].forEach((row) => {
            const month = new Date(row.createdAt).getMonth();
            months[month] += Number(row.amount || 0);
        });

        return res.status(200).json({
            success: true,
            data: months.map((value) => Math.round(value * 100) / 100)
        });
    } catch (error) {
        console.error("GET REVENUE CHART ERROR:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to load revenue chart."
        });
    }
};

/* GET /api/admin/recent-activity */
exports.getRecentActivity = async (req, res) => {
    try {
        const limit = 5;
        const order = [["createdAt", "DESC"]];

        const [users, products, payments, promotions, tickets, reports, stores] = await Promise.all([
            safe(User.findAll({ attributes: ["id", "name", "createdAt"], order, limit, raw: true }), []),
            safe(Product.findAll({ attributes: ["id", "title", "status", "createdAt"], order, limit, raw: true }), []),
            safe(Payment.findAll({ where: { status: SUCCESS }, attributes: ["id", "type", "amount", "createdAt"], order, limit, raw: true }), []),
            safe(PromotionPayment.findAll({ where: { status: SUCCESS }, attributes: ["id", "promotionType", "amount", "createdAt"], order, limit, raw: true }), []),
            safe(SupportTicket.findAll({ attributes: ["id", "subject", "createdAt"], order, limit, raw: true }), []),
            safe(Report.findAll({ attributes: ["id", "reason", "createdAt"], order, limit, raw: true }), []),
            safe(Store.findAll({ attributes: ["id", "storeName", "createdAt"], order, limit, raw: true }), [])
        ]);

        const money = (v) => `GH₵ ${Number(v || 0).toFixed(2)}`;

        const items = [
            ...users.map((u) => ({ type: "user", text: `New user registered: ${u.name}`, link: `/admin/users/${u.id}`, createdAt: u.createdAt })),
            ...stores.map((s) => ({ type: "store", text: `New store: ${s.storeName}`, link: `/admin/store/${s.id}`, createdAt: s.createdAt })),
            ...products.map((p) => ({
                type: "product",
                text: p.status === "Pending" ? `Product awaiting approval: ${p.title}` : `Product listed: ${p.title}`,
                link: `/admin/product/${p.id}`,
                createdAt: p.createdAt
            })),
            ...payments.map((p) => ({ type: "payment", text: `${p.type || "Subscription"} payment received: ${money(p.amount)}`, link: null, createdAt: p.createdAt })),
            ...promotions.map((p) => ({ type: "promotion", text: `${p.promotionType} promotion paid: ${money(p.amount)}`, link: "/admin/homepage", createdAt: p.createdAt })),
            ...tickets.map((t) => ({ type: "support", text: `Support ticket: ${t.subject}`, link: `/admin/support/${t.id}`, createdAt: t.createdAt })),
            ...reports.map((r) => ({ type: "report", text: `Product reported: ${r.reason}`, link: "/admin/reports", createdAt: r.createdAt }))
        ]
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .slice(0, 10);

        return res.status(200).json({ success: true, data: items });
    } catch (error) {
        console.error("GET RECENT ACTIVITY ERROR:", error);
        return res.status(500).json({ success: false, message: "Failed to load recent activity." });
    }
};
