const { Op } = require("sequelize");
const Notification = require("../models/Notification");
const User = require("../models/User");
const Store = require("../models/Store");
const { sendPushToUser } = require("../services/pushNotificationService");
const { sendBulkEmail, assertEmailReady } = require("../services/emailService");
const { getMarketplaceSettings } = require("../services/marketplaceSettingsService");

/* Tell each recipient right away: live bell update on the website (socket)
   and a phone push for the app. Runs after the response; failures only log. */
async function announceToRecipients(io, userIds, title, message) {
  for (const userId of userIds) {
    try {
      if (io) {
        const unreadCount = await Notification.count({ where: { userId, isRead: false } });
        io.to(`user:${userId}`).emit("new_system_notification", { title, message, unreadCount });
      }
    } catch (error) {
      console.warn("[ADMIN NOTIFY] socket emit failed:", error.message);
    }
    sendPushToUser(userId, { title, body: message.slice(0, 240), data: { type: "notification" } })
      .catch((error) => console.warn("[ADMIN NOTIFY] push failed:", error.message));
  }
}

exports.getUsers = async (req, res) => {
  try {
    const [users, stores] = await Promise.all([
      User.findAll({ attributes: ["id", "name", "email", "phone", "role", "status"], order: [["name", "ASC"]] }),
      Store.findAll({ attributes: ["userId"], group: ["userId"] })
    ]);
    const sellerIds = new Set(stores.map((store) => Number(store.userId)));
    return res.json({ success: true, users: users.map((user) => ({ ...user.toJSON(), isSeller: sellerIds.has(Number(user.id)) })) });
  } catch (error) {
    console.error("NOTIFICATION RECIPIENTS ERROR", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

const SITE_URL = process.env.SITE_URL || "https://kadmarket.com";

const escapeHtml = (value) => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

/* Branded announcement email. Title and message are escaped; new lines
   in the message are kept. */
function buildAnnouncementEmail({ siteName, title, message, name }) {
  const safeSite = escapeHtml(siteName);
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message).replace(/\r?\n/g, "<br>");
  const greeting = name ? `Hello ${escapeHtml(String(name).split(" ")[0])},` : "Hello,";
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${safeTitle}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;">
<div style="max-width:600px;margin:32px auto;padding:16px;">
<div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:28px;">
<p style="margin:0 0 18px;color:#2563eb;font-weight:bold;font-size:15px;">${safeSite}</p>
<h2 style="margin:0 0 16px;color:#111827;font-size:22px;">${safeTitle}</h2>
<p style="margin:0 0 12px;color:#374151;line-height:1.7;">${greeting}</p>
<p style="margin:0 0 24px;color:#374151;line-height:1.7;">${safeMessage}</p>
<a href="${SITE_URL}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;">Open ${safeSite}</a>
</div>
<p style="text-align:center;color:#9ca3af;font-size:12px;margin:16px 0 0;">You are receiving this because you have an account on ${safeSite}.</p>
</div></body></html>`;
  const text = `${greeting}\n\n${title}\n\n${message}\n\n${SITE_URL}`;
  return { html, text };
}

const USER_FIELDS = ["id", "name", "email", "status", "emailNotifications"];

exports.sendNotification = async (req, res) => {
  try {
    const title = String(req.body.title || "").trim();
    const message = String(req.body.message || "").trim();
    const recipient = String(req.body.recipient || "Everyone").trim();
    const sendInApp = req.body.sendInApp !== false && req.body.sendInApp !== "false";
    const sendEmail = req.body.sendEmail === true || req.body.sendEmail === "true";
    if (!title || !message) return res.status(400).json({ success: false, message: "Title and message are required." });
    if (title.length > 160 || message.length > 5000) return res.status(400).json({ success: false, message: "Title or message is too long." });
    if (!sendInApp && !sendEmail) return res.status(400).json({ success: false, message: "Choose at least one way to send: in-app or email." });

    if (sendEmail) {
      try {
        await assertEmailReady();
      } catch (error) {
        return res.status(400).json({ success: false, message: `Email is not ready: ${error.message}` });
      }
    }

    /* People the admin picked by hand get the email even if they turned
       email notifications off; group sends respect that setting. */
    let pickedByHand = false;
    let users = [];
    if (recipient === "Single" || recipient === "User" || recipient === "Specific User") {
      const id = Number(req.body.userId);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, message: "Select a valid user." });
      const user = await User.findByPk(id, { attributes: USER_FIELDS });
      if (!user) return res.status(404).json({ success: false, message: "Selected user was not found." });
      users = [user];
      pickedByHand = true;
    } else if (recipient === "Selected Users") {
      const ids = [...new Set((Array.isArray(req.body.userIds) ? req.body.userIds : [])
        .map(Number).filter((id) => Number.isInteger(id) && id > 0))];
      if (!ids.length) return res.status(400).json({ success: false, message: "Select at least one user." });
      if (ids.length > 5000) return res.status(400).json({ success: false, message: "Too many users selected." });
      users = await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: USER_FIELDS });
      pickedByHand = true;
    } else if (recipient === "Sellers") {
      const stores = await Store.findAll({ attributes: ["userId"], group: ["userId"] });
      const ids = stores.map((store) => store.userId).filter(Boolean);
      users = ids.length ? await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: USER_FIELDS }) : [];
    } else if (recipient === "Buyers") {
      const stores = await Store.findAll({ attributes: ["userId"], group: ["userId"] });
      const sellerIds = stores.map((store) => store.userId).filter(Boolean);
      users = await User.findAll({ where: { role: "user", ...(sellerIds.length ? { id: { [Op.notIn]: sellerIds } } : {}) }, attributes: USER_FIELDS });
    } else if (recipient === "Administrators") {
      users = await User.findAll({ where: { role: "admin" }, attributes: USER_FIELDS });
    } else if (recipient === "Everyone" || recipient === "All users") {
      users = await User.findAll({ attributes: USER_FIELDS });
    } else {
      return res.status(400).json({ success: false, message: "Unsupported recipient group." });
    }

    if (!users.length) return res.status(200).json({ success: true, sent: 0, message: "There are no users in the selected audience." });

    const parts = [];
    const result = { success: true, sent: 0, inApp: 0, email: null };

    if (sendInApp) {
      const records = users.map((user) => ({ userId: user.id, title, message, type: "System", isRead: false }));
      await Notification.bulkCreate(records);
      setImmediate(() => {
        announceToRecipients(req.app.get("io"), records.map((r) => r.userId), title, message)
          .catch((error) => console.warn("[ADMIN NOTIFY] announce failed:", error.message));
      });
      result.inApp = records.length;
      result.sent = records.length;
      parts.push(`In-app notification delivered to ${records.length} account(s).`);
    }

    if (sendEmail) {
      const seen = new Set();
      let skipped = 0;
      const emailUsers = users.filter((user) => {
        const address = String(user.email || "").trim().toLowerCase();
        if (!address || seen.has(address)) { skipped += 1; return false; }
        if (!pickedByHand && (user.status === "blocked" || user.emailNotifications === false)) { skipped += 1; return false; }
        seen.add(address);
        return true;
      });

      let siteName = "KAD Marketplace";
      try {
        const settings = await getMarketplaceSettings();
        siteName = settings?.marketplaceName || settings?.marketplace_name || siteName;
      } catch (error) {
        console.warn("[ADMIN NOTIFY] settings read failed:", error.message);
      }

      const messages = emailUsers.map((user) => ({
        to: String(user.email).trim(),
        subject: title,
        ...buildAnnouncementEmail({ siteName, title, message, name: user.name })
      }));

      if (messages.length > 1000) {
        /* Large sends run after the response so the admin page does not time out. */
        setImmediate(() => {
          sendBulkEmail(messages)
            .then((outcome) => console.log("[ADMIN NOTIFY] background email done:", { sent: outcome.sent, failed: outcome.failed }))
            .catch((error) => console.error("[ADMIN NOTIFY] background email failed:", error.message));
        });
        result.email = { queued: messages.length, skipped };
        parts.push(`Email is being sent to ${messages.length} address(es) in the background.`);
      } else {
        const outcome = await sendBulkEmail(messages);
        result.email = { sent: outcome.sent, failed: outcome.failed, skipped, error: outcome.errors[0]?.error || null };
        if (!sendInApp) result.sent = outcome.sent;
        if (outcome.failed && !outcome.sent) {
          result.success = sendInApp;
          parts.push(`Email failed: ${outcome.errors[0]?.error || "unknown error"}.`);
        } else {
          parts.push(`Email sent to ${outcome.sent} address(es)${outcome.failed ? `, ${outcome.failed} failed (${outcome.errors[0]?.error})` : ""}.`);
        }
      }
      if (skipped) parts.push(`${skipped} skipped (no email, duplicate, blocked or email notifications turned off).`);
    }

    result.message = parts.join(" ");
    return res.status(result.success ? 201 : 502).json(result);
  } catch (error) {
    console.error("SEND ADMIN NOTIFICATION ERROR", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
