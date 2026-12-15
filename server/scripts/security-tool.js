/* =========================================================
   SECURITY TOOL (run on the server when locked out)

   On the VPS:
     docker exec kad-api node scripts/security-tool.js unblock 1.2.3.4
     docker exec kad-api node scripts/security-tool.js reset-owner-code
     docker exec kad-api node scripts/security-tool.js list-blocked

   unblock           removes an address from Blocked IPs
                     (the running site picks it up within a minute)
   reset-owner-code  sets the main super admin's access code back to 2001
   list-blocked      shows the 30 newest blocked addresses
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
    } else if (command === "reset-owner-code") {
        const superAdmin = require("../services/superAdmin");
        const ownerId = await superAdmin.getOwnerId({ fresh: true });
        if (!ownerId) throw new Error("No super admin account found.");
        await User.update({ adminAccessCode: await bcrypt.hash("2001", 10) }, { where: { id: ownerId } });
        console.log(`Super admin (#${ownerId}) access code is now 2001. Change it on Admin > Access Codes.`);
    } else if (command === "list-blocked") {
        const rows = await BlockedIp.findAll({ order: [["createdAt", "DESC"]], limit: 30 });
        for (const row of rows) console.log(`${row.ipAddress}\t${row.createdAt.toISOString()}\t${row.reason || ""}`);
    } else {
        console.log("Usage: node scripts/security-tool.js unblock <ip> | reset-owner-code | list-blocked");
    }
    await sequelize.close();
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
