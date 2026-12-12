const express = require("express");

const router = express.Router();

const auth = require("../middleware/auth");
const admin = require("../middleware/admin");

const controller = require("../controllers/reviewController");


router.get("/admin", auth, admin, controller.getAllReviews);
router.delete("/admin/:id", auth, admin, controller.adminDeleteReview);

/* =========================================================
   CREATE REVIEW
   POST /api/reviews
========================================================= */

/* Reviews can be switched off by the admin in Settings > Marketplace */
const reviewsAllowed = async (req, res, next) => {
    try {
        const { getSiteRules } = require("../services/siteRules");
        const rules = await getSiteRules();
        if (!rules.marketplace.allowProductReviews) {
            return res.status(403).json({
                success: false,
                message: "Reviews are switched off on the marketplace at the moment."
            });
        }
    } catch (error) {
        console.error("REVIEW SETTINGS CHECK ERROR:", error.message);
    }
    return next();
};

router.post(
    "/",
    auth,
    reviewsAllowed,
    controller.createReview
);


/* =========================================================
   GET PRODUCT REVIEWS
   GET /api/reviews/product/:productId
========================================================= */

router.get(
    "/product/:productId",
    controller.getReviews
);


/* =========================================================
   GET REVIEW SUMMARY
   GET /api/reviews/product/:productId/summary
========================================================= */

router.get(
    "/product/:productId/summary",
    controller.getReviewSummary
);


/* =========================================================
   UPDATE REVIEW
   PUT /api/reviews/:id
========================================================= */

router.put(
    "/:id",
    auth,
    controller.updateReview
);


/* =========================================================
   DELETE REVIEW
   DELETE /api/reviews/:id
========================================================= */

router.delete(
    "/:id",
    auth,
    controller.deleteReview
);


module.exports = router;