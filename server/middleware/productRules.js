/* =========================================================
   PRODUCT RULES FROM ADMIN SETTINGS
   Runs after the image upload on create and edit:
   - posting can be paused by the admin (create only)
   - maximum images per product
   - maximum product price
   - maximum products per seller (create only)
   Uploaded images are removed again when a rule fails.
========================================================= */

const { Op } = require("sequelize");
const { Product } = require("../models");
const { cleanupUploadedFiles } = require("./upload");
const { getSiteRules } = require("../services/siteRules");

module.exports = (mode = "create") => async (req, res, next) => {
    const reject = async (status, message) => {
        try {
            await cleanupUploadedFiles(req);
        } catch (error) {
            console.error("PRODUCT RULES CLEANUP ERROR:", error.message);
        }
        return res.status(status).json({ success: false, message });
    };

    try {
        const rules = (await getSiteRules()).marketplace;
        const files = Array.isArray(req.files) ? req.files : [];

        if (mode === "create" && !rules.allowProductPosting) {
            return reject(403, "Posting new products is paused by the marketplace at the moment.");
        }

        if (files.length > rules.maxProductImages) {
            return reject(400, `You can upload at most ${rules.maxProductImages} images for one product.`);
        }

        const price = req.body?.price;
        if (
            rules.maxProductPrice > 0 &&
            price !== undefined &&
            price !== "" &&
            Number(price) > rules.maxProductPrice
        ) {
            return reject(400, `The highest price allowed is GH₵ ${rules.maxProductPrice.toLocaleString()}.`);
        }

        if (mode === "create" && rules.maxProductsPerUser > 0 && req.user?.id) {
            const count = await Product.count({
                where: { userId: req.user.id, deleted: { [Op.not]: true } }
            });

            if (count >= rules.maxProductsPerUser) {
                return reject(400, `You have reached the limit of ${rules.maxProductsPerUser} products per seller.`);
            }
        }

        return next();
    } catch (error) {
        console.error("PRODUCT RULES ERROR:", error.message);
        return next();
    }
};
