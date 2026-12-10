import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../config/axios";
import getImageUrl from "../../utils/imageUrl";
import "./AdminModeration.css";

const ACTIONS = {
    hide_listing: {
        title: "Hide this listing",
        help: "The listing is taken off the marketplace and the seller is told why. Other open reports on it are closed too.",
        placeholder: "Reason shown to the seller (optional)",
        button: "Hide listing",
        tone: "danger"
    },
    warn_seller: {
        title: "Warn the seller",
        help: "The seller gets a warning notification. The listing stays up.",
        placeholder: "Warning message (leave empty for the standard warning)",
        button: "Send warning",
        tone: "warn"
    },
    suspend_store: {
        title: "Suspend the store",
        help: "The seller's whole store is suspended and they are told to contact support to appeal.",
        placeholder: "Message to the seller (optional)",
        button: "Suspend store",
        tone: "danger"
    },
    dismiss: {
        title: "Dismiss report",
        help: "Nothing changes for the seller. The report is closed.",
        placeholder: "Private note for other admins (optional)",
        button: "Dismiss",
        tone: "primary"
    }
};

const ACTION_LABELS = {
    dismissed: "Dismissed",
    hide_listing: "Listing hidden",
    warn_seller: "Seller warned",
    suspend_store: "Store suspended"
};

function ReportsPage() {

    const [status, setStatus] = useState("Pending");
    const [reports, setReports] = useState([]);
    const [counts, setCounts] = useState({ pending: 0, resolved: 0 });
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [dialog, setDialog] = useState(null);
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);

    const loadReports = useCallback(async () => {
        try {
            setLoading(true);
            const response = await api.get("/reports/admin", { params: status === "All" ? {} : { status } });
            setReports(response.data?.reports || []);
            setCounts(response.data?.counts || { pending: 0, resolved: 0 });
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to load reports." });
        } finally {
            setLoading(false);
        }
    }, [status]);

    useEffect(() => { loadReports(); }, [loadReports]);

    const openDialog = (report, action) => {
        setNote("");
        setDialog({ report, action });
    };

    const runAction = async (report, action, actionNote = "") => {
        try {
            setBusy(true);
            const response = await api.put(`/reports/admin/${report.id}/action`, { action, note: actionNote });
            setNotice({ type: "success", text: response.data?.message || "Done." });
            setDialog(null);
            loadReports();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Action failed." });
        } finally {
            setBusy(false);
        }
    };

    const deleteReport = async (report) => {
        if (!window.confirm("Delete this report permanently?")) return;
        try {
            await api.delete(`/reports/admin/${report.id}`);
            setNotice({ type: "success", text: "Report deleted." });
            loadReports();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to delete report." });
        }
    };

    const current = dialog ? ACTIONS[dialog.action] : null;

    return (
        <div className="km-page">

            <div className="km-header">
                <div>
                    <h1>🚩 Reports</h1>
                    <p className="km-subtitle">Listings that buyers flagged. Review each one and decide what happens.</p>
                </div>
                <button className="km-btn ghost" onClick={loadReports}>Refresh</button>
            </div>

            <div className="km-tabs">
                {[
                    ["Pending", `Open (${counts.pending})`],
                    ["Resolved", `Closed (${counts.resolved})`],
                    ["All", "All"]
                ].map(([value, label]) => (
                    <button key={value} className={`km-tab ${status === value ? "active" : ""}`} onClick={() => setStatus(value)}>
                        {label}
                    </button>
                ))}
            </div>

            {notice && <div className={`km-alert ${notice.type}`}>{notice.text}</div>}

            {loading ? (
                <div className="km-empty">Loading reports…</div>
            ) : reports.length === 0 ? (
                <div className="km-empty">{status === "Pending" ? "No open reports. Nice and quiet." : "No reports here."}</div>
            ) : (
                <div className="km-grid">
                    {reports.map((report) => {
                        const product = report.Product;
                        const image = product?.images?.[0];
                        const open = report.status === "Pending";

                        return (
                            <div className="km-card" key={report.id}>

                                <div className="km-card-top">
                                    <img
                                        className="km-thumb"
                                        src={image ? getImageUrl(image) : "/images/product-placeholder.png"}
                                        alt={product?.title || "Product unavailable"}
                                        onError={(event) => { event.currentTarget.src = "/images/product-placeholder.png"; }}
                                    />
                                    <div style={{ minWidth: 0 }}>
                                        <h3>
                                            {product ? <Link to={`/admin/product/${product.id}`}>{product.title}</Link> : "Product deleted"}
                                        </h3>
                                        {product && <div className="km-muted">GH₵ {product.price ?? "—"} · {product.location || "No location"}</div>}
                                        <div style={{ marginTop: 6, display: "flex", gap: 6, flexWrap: "wrap" }}>
                                            <span className={`km-badge ${open ? "pending" : "resolved"}`}>{open ? "Open" : "Closed"}</span>
                                            {product?.status === "Rejected" && <span className="km-badge hidden">Listing hidden</span>}
                                            {report.reportCount > 1 && <span className="km-badge info">Reported {report.reportCount}×</span>}
                                        </div>
                                    </div>
                                </div>

                                <p className="km-row"><strong>Reason:</strong>{report.reason}</p>
                                {report.description && <p className="km-row"><strong>Details:</strong>{report.description}</p>}
                                <p className="km-row"><strong>Reported by:</strong>{report.User?.name || "Unknown"} {report.User?.phone ? `· ${report.User.phone}` : ""}</p>
                                <p className="km-row">
                                    <strong>Seller:</strong>
                                    {report.Seller?.name || "Unknown"}
                                    {report.Store && (
                                        <> · <Link to={`/admin/store/${report.Store.id}`}>{report.Store.storeName}</Link>{" "}
                                            {report.Store.status === "Suspended" && <span className="km-badge suspended">Suspended</span>}
                                            {report.Store.verified && <span className="km-badge approved">Verified</span>}
                                        </>
                                    )}
                                </p>
                                <p className="km-muted">Reported {new Date(report.createdAt).toLocaleString()}</p>

                                {!open && (
                                    <p className="km-row">
                                        <strong>Outcome:</strong>{ACTION_LABELS[report.actionTaken] || "Resolved"}
                                        {report.resolvedAt ? ` on ${new Date(report.resolvedAt).toLocaleDateString()}` : ""}
                                        {report.adminNote ? ` · "${report.adminNote}"` : ""}
                                    </p>
                                )}

                                <div className="km-actions">
                                    {open ? (
                                        <>
                                            {product && product.status !== "Rejected" && (
                                                <button className="km-btn danger" onClick={() => openDialog(report, "hide_listing")}>Hide listing</button>
                                            )}
                                            {report.Seller && <button className="km-btn warn" onClick={() => openDialog(report, "warn_seller")}>Warn seller</button>}
                                            {report.Store && report.Store.status !== "Suspended" && (
                                                <button className="km-btn ghost" onClick={() => openDialog(report, "suspend_store")}>Suspend store</button>
                                            )}
                                            <button className="km-btn primary" onClick={() => openDialog(report, "dismiss")}>Dismiss</button>
                                        </>
                                    ) : (
                                        <button className="km-btn ghost" onClick={() => runAction(report, "reopen")}>Reopen</button>
                                    )}
                                    <button className="km-btn ghost small" onClick={() => deleteReport(report)}>Delete</button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {dialog && current && (
                <div className="km-modal-backdrop" onClick={() => !busy && setDialog(null)}>
                    <div className="km-modal" onClick={(event) => event.stopPropagation()}>
                        <h2>{current.title}</h2>
                        <p className="km-muted">{current.help}</p>
                        <div className="km-form">
                            <textarea
                                className="km-textarea"
                                placeholder={current.placeholder}
                                value={note}
                                maxLength={1000}
                                onChange={(event) => setNote(event.target.value)}
                            />
                            <div className="km-actions">
                                <button className={`km-btn ${current.tone}`} disabled={busy} onClick={() => runAction(dialog.report, dialog.action, note)}>
                                    {busy ? "Working…" : current.button}
                                </button>
                                <button className="km-btn ghost" disabled={busy} onClick={() => setDialog(null)}>Cancel</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}

export default ReportsPage;
