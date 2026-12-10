const createAuditLog = require("../utils/auditLogger");
const Review = require("../models/Review");
const Product = require("../models/Product");
const User = require("../models/User");

/* =========================================================
   CREATE REVIEW
   POST /api/reviews
========================================================= */
exports.createReview = async (req, res) => {
    try {
        const {
            productId,
            rating,
            title,
            comment
        } = req.body;

        /* =========================================
           VALIDATE PRODUCT
        ========================================= */

        if (!productId) {
            return res.status(400).json({
                success: false,
                message: "Product ID is required."
            });
        }

        /* =========================================
           VALIDATE RATING
        ========================================= */

        const numericRating = Number(rating);

        if (
            !Number.isInteger(numericRating) ||
            numericRating < 1 ||
            numericRating > 5
        ) {
            return res.status(400).json({
                success: false,
                message: "Rating must be between 1 and 5."
            });
        }

        /* =========================================
           VALIDATE COMMENT
        ========================================= */

        if (!comment || !String(comment).trim()) {
            return res.status(400).json({
                success: false,
                message: "Review comment is required."
            });
        }

        /* =========================================
           FIND PRODUCT
        ========================================= */

        const product = await Product.findByPk(productId);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found."
            });
        }

        /* =========================================
           CHECK DUPLICATE REVIEW
        ========================================= */

        const existingReview = await Review.findOne({
            where: {
                buyerId: req.user.id,
                productId
            }
        });

        if (existingReview) {
            return res.status(400).json({
                success: false,
                message: "You have already reviewed this product."
            });
        }

        /* =========================================
           TITLE
           
           Database requires title NOT NULL.
           If frontend does not provide one,
           automatically create a safe default.
        ========================================= */

        const reviewTitle =
            title && String(title).trim()
                ? String(title).trim()
                : "Customer Review";

        /* =========================================
           CREATE REVIEW
        ========================================= */

        const review = await Review.create({
            buyerId: req.user.id,

            sellerId: product.userId,

            productId,

            rating: numericRating,

            title: reviewTitle,

            comment: String(comment).trim()
        });

        /* =========================================
           LOAD CREATED REVIEW WITH BUYER
        ========================================= */

        const createdReview = await Review.findByPk(
            review.id,
            {
                include: [
                    {
                        model: User,
                        as: "buyer",
                        attributes: [
                            "id",
                            "name",
                            "profileImage"
                        ]
                    }
                ]
            }
        );

        /* =========================================
           RESPONSE
        ========================================= */

        return res.status(201).json({
            success: true,
            message: "Review submitted successfully.",
            review: createdReview || review
        });

    } catch (error) {

        console.error(
            "CREATE REVIEW ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                error.message ||
                "Unable to create review."
        });
    }
};

/* =========================================================
   GET PRODUCT REVIEWS
   GET /api/reviews/product/:productId
========================================================= */

exports.getReviews = async (req, res) => {
    try {
        const { productId } = req.params;

        if (!productId) {
            return res.status(400).json({
                success: false,
                message: "Product ID is required."
            });
        }

        const reviews = await Review.findAll({
            where: {
                productId
            },

            include: [
                {
                    model: User,
                    as: "buyer",
                    attributes: [
                        "id",
                        "name",
                        "profileImage"
                    ]
                }
            ],

            order: [
                ["createdAt", "DESC"]
            ]
        });

        return res.json({
            success: true,
            reviews
        });

    } catch (error) {
        console.error("GET REVIEWS ERROR:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Unable to load reviews."
        });
    }
};


/* =========================================================
   GET REVIEW SUMMARY
   GET /api/reviews/product/:productId/summary
========================================================= */

exports.getReviewSummary = async (req, res) => {
    try {
        const { productId } = req.params;

        if (!productId) {
            return res.status(400).json({
                success: false,
                message: "Product ID is required."
            });
        }

        const reviews = await Review.findAll({
            where: {
                productId
            },
            attributes: [
                "rating"
            ]
        });

        const totalReviews = reviews.length;

        const stars = {
            5: 0,
            4: 0,
            3: 0,
            2: 0,
            1: 0
        };

        let totalRating = 0;

        reviews.forEach((review) => {
            const rating = Number(review.rating);

            if (stars[rating] !== undefined) {
                stars[rating]++;
                totalRating += rating;
            }
        });

        const averageRating =
            totalReviews === 0
                ? 0
                : Number(
                    (totalRating / totalReviews).toFixed(1)
                );

        return res.json({
            success: true,
            averageRating,
            totalReviews,
            stars
        });

    } catch (error) {
        console.error(
            "GET REVIEW SUMMARY ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                error.message ||
                "Unable to load review summary."
        });
    }
};


/* =========================================================
   UPDATE REVIEW
   PUT /api/reviews/:id
========================================================= */

exports.updateReview = async (req, res) => {
    try {
        const { id } = req.params;

        const {
            rating,
            title,
            comment
        } = req.body;

        const review = await Review.findByPk(id);

        if (!review) {
            return res.status(404).json({
                success: false,
                message: "Review not found."
            });
        }

        if (String(review.buyerId) !== String(req.user.id)) {
            return res.status(403).json({
                success: false,
                message: "Access denied."
            });
        }

        if (rating !== undefined) {
            const numericRating = Number(rating);

            if (
                !Number.isInteger(numericRating) ||
                numericRating < 1 ||
                numericRating > 5
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Rating must be between 1 and 5."
                });
            }

            review.rating = numericRating;
        }

        if (title !== undefined) {
            review.title = title
                ? String(title).trim()
                : null;
        }

        if (comment !== undefined) {
            if (!String(comment).trim()) {
                return res.status(400).json({
                    success: false,
                    message: "Review comment cannot be empty."
                });
            }

            review.comment = String(comment).trim();
        }

        await review.save();

        return res.json({
            success: true,
            message: "Review updated successfully.",
            review
        });

    } catch (error) {
        console.error(
            "UPDATE REVIEW ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                error.message ||
                "Unable to update review."
        });
    }
};


/* =========================================================
   DELETE REVIEW
   DELETE /api/reviews/:id
========================================================= */

exports.deleteReview = async (req, res) => {
    try {
        const { id } = req.params;

        const review = await Review.findByPk(id);

        if (!review) {
            return res.status(404).json({
                success: false,
                message: "Review not found."
            });
        }

        const isOwner =
            String(review.buyerId) ===
            String(req.user.id);

        const isAdmin =
            req.user.role === "admin" ||
            (req.user.roles || []).some(
                (role) => ["Admin", "Super Admin"].includes(role)
            );

        if (!isOwner && !isAdmin) {
            return res.status(403).json({
                success: false,
                message: "Access denied."
            });
        }

        await review.destroy();

        return res.json({
            success: true,
            message: "Review deleted successfully."
        });

    } catch (error) {
        console.error(
            "DELETE REVIEW ERROR:",
            error
        );

        return res.status(500).json({
            success: false,
            message:
                error.message ||
                "Unable to delete review."
        });
    }
};
exports.getAllReviews = async (req, res) => {
    try {
        const rows = await Review.findAll({
            include: [
                { model: User, as: "buyer", attributes: ["id", "name", "email"] },
                { model: Product, as: "product", attributes: ["id", "title", "userId"] }
            ],
            order: [["createdAt", "DESC"]]
        });

        const sellerIds = [...new Set(rows.map((row) => row.sellerId || row.product?.userId).filter(Boolean))];
        const sellers = sellerIds.length
            ? await User.findAll({ where: { id: sellerIds }, attributes: ["id", "name"] })
            : [];
        const sellerNames = new Map(sellers.map((seller) => [String(seller.id), seller.name]));

        return res.json({
            success: true,
            reviews: rows.map((row) => {
                const item = row.toJSON();
                const sellerId = item.sellerId || item.product?.userId;
                return {
                    ...item,
                    buyerName: item.buyer?.name || "Unknown buyer",
                    sellerName: sellerNames.get(String(sellerId)) || (sellerId ? `Seller #${sellerId}` : "Unknown seller"),
                    productTitle: item.product?.title || "Deleted product",
                    review: item.comment || ""
                };
            })
        });
    } catch (error) {
        console.error("ADMIN GET REVIEWS ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to load reviews." });
    }
};

exports.adminDeleteReview = async (req, res) => {
    try {
        const review = await Review.findByPk(req.params.id);

        if (!review) {
            return res.status(404).json({ success: false, message: "Review not found." });
        }

        const summary = `Deleted review #${review.id} (${review.rating}★) on product #${review.productId}`;
        await review.destroy();
        await createAuditLog(req.user.id, "REVIEW_DELETED", summary, req);

        return res.json({ success: true, message: "Review deleted." });
    } catch (error) {
        console.error("ADMIN DELETE REVIEW ERROR:", error);
        return res.status(500).json({ success: false, message: "Unable to delete review." });
    }
};
