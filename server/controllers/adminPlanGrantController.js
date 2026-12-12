/* =========================================================
   ADMIN: GIVE PLANS FOR FREE + PROMOTION PRICES
   - give a user a subscription plan without payment
   - end a plan the admin gave
   - edit the Featured / Trending / Recommended promotion prices
========================================================= */

const { Op } = require("sequelize");
const {
    User,
    Subscription,
    SubscriptionPlan,
    Notification,
    AuditLog
} = require("../models");
const {
    getPromotionPrices,
    savePromotionPrices
} = require("../services/promotionPrices");

const writeAudit = async (req, action, entityId, details) => {
    try {
        await AuditLog.create({
            adminId: req.user?.id || null,
            action,
            entity: action.startsWith("PROMOTION") ? "PromotionPrices" : "Subscription",
            entityId: entityId || null,
            description: typeof details === "string" ? details : JSON.stringify(details),
            ipAddress: req.ip,
            userAgent: req.headers?.["user-agent"]
        });
        req._audited = true;
    } catch (error) {
        console.error("PLAN GRANT AUDIT ERROR:", error.message);
    }
};

const userAttributes = ["id", "name", "email", "phone", "role", "status"];

/* GET /api/admin/plan-grants
   Plans, promotion prices and the latest active subscriptions. */
exports.overview = async (req, res) => {
    try {
        const [plans, prices, subscriptions] = await Promise.all([
            SubscriptionPlan.findAll({ order: [["price", "ASC"]] }),
            getPromotionPrices(),
            Subscription.findAll({
                where: { status: "active" },
                include: [
                    { model: User, as: "user", attributes: userAttributes, required: false },
                    { model: SubscriptionPlan, as: "subscriptionPlan", required: false }
                ],
                order: [["updatedAt", "DESC"]],
                limit: 100
            })
        ]);
        return res.json({ success: true, plans, prices, subscriptions });
    } catch (error) {
        console.error("PLAN GRANT OVERVIEW ERROR:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

/* GET /api/admin/plan-grants/users?q=  — find a user by name, email or phone */
exports.searchUsers = async (req, res) => {
    try {
        const q = String(req.query.q || "").trim();
        if (q.length < 2) return res.json({ success: true, users: [] });
        const like = { [Op.like]: `%${q}%` };
        const where = { [Op.or]: [{ name: like }, { email: like }, { phone: like }] };
        if (/^\d+$/.test(q)) where[Op.or].push({ id: Number(q) });
        const users = await User.findAll({ where, attributes: userAttributes, limit: 15, order: [["name", "ASC"]] });
        const ids = users.map((u) => u.id);
        const subs = ids.length
            ? await Subscription.findAll({
                where: { userId: ids },
                include: [{ model: SubscriptionPlan, as: "subscriptionPlan", required: false }],
                order: [["createdAt", "DESC"]]
            })
            : [];
        const latest = {};
        subs.forEach((s) => { if (!latest[s.userId]) latest[s.userId] = s; });
        return res.json({
            success: true,
            users: users.map((u) => {
                const s = latest[u.id];
                return {
                    ...u.toJSON(),
                    subscription: s
                        ? {
                            id: s.id,
                            status: s.status,
                            endDate: s.endDate,
                            planName: s.subscriptionPlan?.name || null
                        }
                        : null
                };
            })
        });
    } catch (error) {
        console.error("PLAN GRANT USER SEARCH ERROR:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

/* POST /api/admin/plan-grants  { userId, planId, days? }
   Same result as a paid subscription: the user's latest
   subscription is switched to the plan, credits reset. */
exports.grant = async (req, res) => {
    try {
        const userId = Number(req.body.userId);
        const planId = Number(req.body.planId);
        const user = userId ? await User.findByPk(userId) : null;
        if (!user) return res.status(404).json({ success: false, message: "User not found." });
        const plan = planId ? await SubscriptionPlan.findByPk(planId) : null;
        if (!plan) return res.status(404).json({ success: false, message: "Plan not found." });

        let days = Number(req.body.days);
        if (!Number.isFinite(days) || days <= 0) days = Number(plan.duration || 30);
        days = Math.min(Math.round(days), 3650);

        const startDate = new Date();
        const endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + days);

        const data = {
            subscriptionPlanId: plan.id,
            status: "active",
            startDate,
            endDate,
            uploadsUsed: 0,
            boostsUsed: 0,
            featuredUsed: 0,
            expressUsed: 0
        };

        let subscription = await Subscription.findOne({ where: { userId: user.id }, order: [["createdAt", "DESC"]] });
        if (subscription) await subscription.update(data);
        else subscription = await Subscription.create({ userId: user.id, ...data });

        try {
            await Notification.create({
                userId: user.id,
                title: "You have a new plan",
                message: `KAD Marketplace has given you the ${plan.name} plan for ${days} days.`,
                type: "System",
                link: "/dashboard",
                isRead: false
            });
        } catch (error) {
            console.error("PLAN GRANT NOTIFICATION ERROR:", error.message);
        }

        await writeAudit(req, "PLAN_GIVEN_FREE", subscription.id, {
            userId: user.id, user: user.email, plan: plan.name, days
        });

        return res.status(201).json({
            success: true,
            message: `${plan.name} plan given to ${user.name || user.email} for ${days} days.`,
            subscription
        });
    } catch (error) {
        console.error("PLAN GRANT ERROR:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

/* PUT /api/admin/plan-grants/:id/end — end an active plan now */
exports.end = async (req, res) => {
    try {
        const subscription = await Subscription.findByPk(req.params.id);
        if (!subscription) return res.status(404).json({ success: false, message: "Subscription not found." });
        await subscription.update({ status: "cancelled", endDate: new Date() });
        await writeAudit(req, "PLAN_ENDED", subscription.id, { userId: subscription.userId });
        return res.json({ success: true, message: "Plan ended.", subscription });
    } catch (error) {
        console.error("PLAN END ERROR:", error);
        return res.status(500).json({ success: false, message: error.message });
    }
};

/* GET / PUT /api/admin/promotion-prices */
exports.getPrices = async (req, res) => {
    return res.json({ success: true, prices: await getPromotionPrices() });
};

exports.updatePrices = async (req, res) => {
    try {
        const before = await getPromotionPrices();
        const prices = await savePromotionPrices(req.body || {});
        await writeAudit(req, "PROMOTION_PRICES_UPDATED", null, { before, after: prices });
        return res.json({ success: true, message: "Promotion prices saved.", prices });
    } catch (error) {
        return res.status(error.status || 500).json({ success: false, message: error.message });
    }
};
