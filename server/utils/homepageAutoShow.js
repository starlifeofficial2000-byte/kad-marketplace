/* =========================================================
   ONE-TIME: SHOW PAID PROMOTIONS ON THE HOMEPAGE
   Paid promotions used to wait for an admin to switch on
   "show on homepage". They now show automatically. This
   switches on the ones that were still waiting, once.
========================================================= */

const { Op } = require("sequelize");
const { ProductPromotion, Setting } = require("../models");

const FLAG = "migration_homepage_auto_show_v1";

module.exports = async function homepageAutoShow() {
    try {
        const done = await Setting.findOne({ where: { settingKey: FLAG } });

        if (done) {
            return;
        }

        const [count] = await ProductPromotion.update(
            { showOnHomepage: true },
            {
                where: {
                    paymentStatus: "PAID",
                    status: "APPROVED",
                    showOnHomepage: { [Op.not]: true }
                }
            }
        );

        await Setting.create({
            settingKey: FLAG,
            settingValue: new Date().toISOString(),
            category: "System"
        });

        console.log(`✅ Homepage promotions now automatic (${count} switched on).`);
    } catch (error) {
        console.error("HOMEPAGE AUTO SHOW MIGRATION ERROR:", error.message);
    }
};
