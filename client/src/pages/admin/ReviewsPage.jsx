import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../config/axios";
import "./AdminModeration.css";

const stars = (rating) => {
    const value = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    return "★".repeat(value) + "☆".repeat(5 - value);
};

function ReviewsPage() {

    const [reviews, setReviews] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [rating, setRating] = useState("all");
    const [notice, setNotice] = useState(null);

    const loadReviews = async () => {
        try {
            setLoading(true);
            const response = await api.get("/reviews/admin");
            setReviews(response.data?.reviews || []);
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to load reviews." });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { loadReviews(); }, []);

    const deleteReview = async (review) => {
        if (!window.confirm("Delete this review? It will disappear from the product page.")) return;
        try {
            await api.delete(`/reviews/admin/${review.id}`);
            setNotice({ type: "success", text: "Review deleted." });
            setReviews((rows) => rows.filter((row) => row.id !== review.id));
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to delete review." });
        }
    };

    const filtered = useMemo(() => {
        const term = search.trim().toLowerCase();
        return reviews.filter((review) => {
            if (rating === "low" && Number(review.rating) > 2) return false;
            if (rating !== "all" && rating !== "low" && Number(review.rating) !== Number(rating)) return false;
            if (!term) return true;
            return [review.review, review.title, review.buyerName, review.sellerName, review.productTitle]
                .some((value) => String(value || "").toLowerCase().includes(term));
        });
    }, [reviews, search, rating]);

    return (
        <div className="km-page">

            <div className="km-header">
                <div>
                    <h1>⭐ Reviews</h1>
                    <p className="km-subtitle">Remove fake, abusive or off-topic reviews.</p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input className="km-input" placeholder="Search reviews, buyers, sellers…" value={search} onChange={(event) => setSearch(event.target.value)} />
                    <select className="km-select" value={rating} onChange={(event) => setRating(event.target.value)}>
                        <option value="all">All ratings</option>
                        <option value="low">1–2 stars</option>
                        {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} stars</option>)}
                    </select>
                </div>
            </div>

            {notice && <div className={`km-alert ${notice.type}`}>{notice.text}</div>}

            {loading ? (
                <div className="km-empty">Loading reviews…</div>
            ) : filtered.length === 0 ? (
                <div className="km-empty">No reviews match.</div>
            ) : (
                <div className="km-table-wrap">
                    <table className="km-table">
                        <thead>
                            <tr>
                                <th>Rating</th>
                                <th>Review</th>
                                <th>Product</th>
                                <th>Buyer</th>
                                <th>Seller</th>
                                <th>Date</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.map((review) => (
                                <tr key={review.id}>
                                    <td><span className="km-stars">{stars(review.rating)}</span></td>
                                    <td style={{ maxWidth: 320 }}>
                                        {review.title && <strong>{review.title}<br /></strong>}
                                        {review.review || <span className="km-muted">No comment</span>}
                                    </td>
                                    <td>
                                        {review.product?.id
                                            ? <Link to={`/product/${review.product.id}`} target="_blank" rel="noreferrer">{review.productTitle}</Link>
                                            : review.productTitle}
                                    </td>
                                    <td>{review.buyerName}</td>
                                    <td>{review.sellerName}</td>
                                    <td className="km-muted">{new Date(review.createdAt).toLocaleDateString()}</td>
                                    <td><button className="km-btn danger small" onClick={() => deleteReview(review)}>Delete</button></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

export default ReviewsPage;
