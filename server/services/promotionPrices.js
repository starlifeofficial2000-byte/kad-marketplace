/* =========================================================
   PROMOTION PRICES
   The prices sellers pay to promote a product when they have
   no plan credits left. Admin edits them on
   Admin > Plans & Prices. Stored in the Settings table under
   "promotion_prices". Defaults are the old fixed prices.
     Feature -> Featured section
     Boost   -> Trending section
     Express -> Recommended section
========================================================= */

const { Setting } = require("../models");

const KEY = "promotion_prices";

const DEFAULT_PRICES = { Feature: 20, Boost: 10, Express: 15 };

const clean = (value, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0
        ? Math.round(number * 100) / 100
        : fallback;
};

async function getPromotionPrices() {
    try {
        const row = await Setting.findOne({ where: { settingKey: KEY } });
        const saved = row?.settingValue ? JSON.parse(row.settingValue) : {};
        return {
            Feature: clean(saved.Feature, DEFAULT_PRICES.Feature),
            Boost: clean(saved.Boost, DEFAULT_PRICES.Boost),
            Express: clean(saved.Express, DEFAULT_PRICES.Express)
        };
    } catch (error) {
        console.error("PROMOTION PRICES LOAD ERROR:", error.message);
        return { ...DEFAULT_PRICES };
    }
}

async function savePromotionPrices(input = {}) {
    const current = await getPromotionPrices();
    const next = {};
    for (const type of Object.keys(DEFAULT_PRICES)) {
        if (input[type] === undefined || input[type] === "") {
            next[type] = current[type];
            continue;
        }
        const number = Number(input[type]);
        if (!Number.isFinite(number) || number <= 0 || number > 100000) {
            const error = new Error(`Enter a price above 0 for ${type}.`);
            error.status = 400;
            throw error;
        }
        next[type] = Math.round(number * 100) / 100;
    }
    const [row] = await Setting.findOrCreate({
        where: { settingKey: KEY },
        defaults: { settingKey: KEY, settingValue: JSON.stringify(next), category: "Promotions" }
    });
    await row.update({ settingValue: JSON.stringify(next) });
    return next;
}

module.exports = { getPromotionPrices, savePromotionPrices, DEFAULT_PRICES };
