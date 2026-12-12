const express = require("express");

const router = express.Router();

const auth =
    require("../middleware/auth");

const promotionController =
    require("../controllers/promotionController");


/* ==========================================
   PROMOTION PRICES (set by admin)
========================================== */

router.get("/prices", async (req, res) => {
    const { getPromotionPrices } = require("../services/promotionPrices");
    return res.json({ success: true, prices: await getPromotionPrices() });
});


/* ==========================================
   INITIALIZE PROMOTION
========================================== */

router.post(

    "/initialize",

    auth,

    promotionController.initializePromotion

);


/* ==========================================
   VERIFY PAYMENT
========================================== */

router.get(

    "/verify/:reference",

    auth,

    promotionController.verifyPromotion

);


/* ==========================================
   MY PROMOTION HISTORY
========================================== */

router.get(

    "/my-promotions",

    auth,

    promotionController.getMyPromotions

);


module.exports = router;