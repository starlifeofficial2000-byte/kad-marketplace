/* =========================================================
   SECURITY TOOL (run on the server when locked out)

   On the VPS:
     docker exec kad-api node scripts/security-tool.js unblock 1.2.3.4
     docker exec kad-api node scripts/security-tool.js reset-owner-code
     docker exec kad-api node scripts/security-tool.js list-blocked
     docker exec kad-api node scripts/security-tool.js unblock-crawlers
     docker exec kad-api node scripts/security-tool.js unlock-owner
     docker exec kad-api node scripts/security-tool.js trust 1.2.3.4
     docker exec kad-api node scripts/security-tool.js untrust 1.2.3.4
     docker exec kad-api node scripts/security-tool.js list-trusted
     docker exec kad-api node scripts/security-tool.js reset-authenticator
     docker exec kad-api node scripts/security-tool.js scan-text
     docker exec kad-api node scripts/security-tool.js scan-text fix

   unblock           removes an address from Blocked IPs
                     (the running site picks it up within a minute)
   reset-owner-code  sets the main super admin's access code back to 2001
   list-blocked      shows the 30 newest blocked addresses
   unblock-crawlers  removes automatic blocks on verified search engine
                     crawlers (Googlebot, Bingbot ...; checked by reverse +
                     forward DNS). Blocks an admin added by hand stay.
   unlock-owner      clears a wrong-password lock on the main super admin
   trust             an address that is never blocked (also unblocks it)
   untrust           takes an address off the trusted list
   list-trusted      shows trusted addresses
   reset-authenticator  main super admin lost the phone: sign-in codes go by email again
   scan-text         lists saved names, messages, listings ... that hold HTML or
                     script code; "scan-text fix" also removes that code
========================================================= */
require("dotenv").config();

const bcrypt = require("bcryptjs");

async function main() {
    const [command, value] = process.argv.slice(2);
    require("../models");
    const sequelize = require("../config/database");
    const { BlockedIp, User } = require("../models");

    if (command === "unblock" && value) {
        const count = await BlockedIp.destroy({ where: { ipAddress: value.trim().toLowerCase() } });
        console.log(count ? `Unblocked ${value}.` : `${value} was not blocked.`);
    } else if (command === "unblock-crawlers") {
        const ipReputation = require("../services/ipReputation");
        const rows = await BlockedIp.findAll({ where: { blockedBy: null }, attributes: ["id", "ipAddress"] });
        let removed = 0;
        for (const row of rows) {
            const engine = await ipReputation.verifyCrawlerIp(row.ipAddress);
            if (!engine) continue;
            await BlockedIp.destroy({ where: { id: row.id, blockedBy: null } });
            console.log(`Unblocked ${row.ipAddress} (verified ${engine} crawler).`);
            removed++;
        }
        console.log(`Checked ${rows.length} automatic blocks, removed ${removed} search engine crawler address(es).` +
            (removed ? " The running site picks it up within a minute." : ""));
    } else if (command === "reset-owner-code") {
        const superAdmin = require("../services/superAdmin");
        const ownerId = await superAdmin.getOwnerId({ fresh: true });
        if (!ownerId) throw new Error("No super admin account found.");
        await User.update({ adminAccessCode: await bcrypt.hash("2001", 10) }, { where: { id: ownerId } });
        console.log(`Super admin (#${ownerId}) access code is now 2001. Change it on Admin > Access Codes.`);
    } else if (command === "unlock-owner") {
        const superAdmin = require("../services/superAdmin");
        const ownerId = await superAdmin.getOwnerId({ fresh: true });
        if (!ownerId) throw new Error("No super admin account found.");
        await User.update({ loginAttempts: 0, lockUntil: null }, { where: { id: ownerId } });
        console.log(`Super admin (#${ownerId}) is unlocked.`);
    } else if (command === "trust" && value) {
        const address = await require("../services/trustedIps").add(value, "added with security-tool");
        console.log(`${address} is trusted and unblocked (the running site picks it up within a minute).`);
    } else if (command === "untrust" && value) {
        const removed = await require("../services/trustedIps").remove(value);
        console.log(removed ? `${value} is no longer trusted.` : `${value} was not on the trusted list.`);
    } else if (command === "list-trusted") {
        const trustedIps = require("../services/trustedIps");
        await trustedIps.refresh();
        for (const row of trustedIps.all()) console.log(`${row.ip}\t${row.label || ""}`);
    } else if (command === "reset-authenticator") {
        const superAdmin = require("../services/superAdmin");
        const ownerId = await superAdmin.getOwnerId({ fresh: true });
        if (!ownerId) throw new Error("No super admin account found.");
        await User.update({ totpSecret: null, totpEnabled: false, totpLastStep: 0 }, { where: { id: ownerId } });
        console.log(`Super admin (#${ownerId}) authenticator app removed; sign-in codes go by email again.`);
    } else if (command === "scan-text") {
        const fix = value === "fix";
        console.log(fix ? "Cleaning saved text..." : "Scanning saved text (nothing is changed)...");
        const report = await require("../services/inputSafety").scanDatabase(sequelize, { fix });
        if (!report.length) {
            console.log("No HTML or script code found in saved text.");
        } else {
            for (const item of report) console.log(`${item.model}: ${item.rows} row(s)`);
            console.log(fix ? "Done: those rows are cleaned." : 'Run "scan-text fix" to clean them.');
        }
    } else if (command === "list-blocked") {
        const rows = await BlockedIp.findAll({ order: [["createdAt", "DESC"]], limit: 30 });
        for (const row of rows) console.log(`${row.ipAddress}\t${row.createdAt.toISOString()}\t${row.reason || ""}`);
    } else {
        console.log("Usage: node scripts/security-tool.js unblock <ip> | reset-owner-code | list-blocked | unblock-crawlers | unlock-owner | trust <ip> | untrust <ip> | list-trusted | reset-authenticator | scan-text [fix]");
    }
    await sequelize.close();
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
