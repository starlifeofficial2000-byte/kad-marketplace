import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../config/axios";
import "./RecentActivity.css";

const timeAgo = (value) => {
    const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
    if (seconds < 60) return "just now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min${minutes === 1 ? "" : "s"} ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
    return new Date(value).toLocaleDateString();
};

function RecentActivity() {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;

        api.get("/admin/recent-activity")
            .then((response) => {
                if (!active) return;
                const data = response.data?.data;
                setItems(Array.isArray(data) ? data : []);
            })
            .catch(() => {
                if (active) setError("Unable to load recent activity.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, []);

    return (
        <div className="dashboard-box">
            <h2>Recent Activities</h2>

            {loading && <div className="activity-item"><span>Loading...</span></div>}

            {!loading && error && <div className="activity-item"><span>{error}</span></div>}

            {!loading && !error && items.length === 0 && (
                <div className="activity-item"><span>No activity yet.</span></div>
            )}

            {!loading && !error && items.map((item, index) => (
                <div className="activity-item" key={`${item.type}-${index}`}>
                    {item.link ? <Link to={item.link}>{item.text}</Link> : <span>{item.text}</span>}
                    <small>{timeAgo(item.createdAt)}</small>
                </div>
            ))}
        </div>
    );
}

export default RecentActivity;
