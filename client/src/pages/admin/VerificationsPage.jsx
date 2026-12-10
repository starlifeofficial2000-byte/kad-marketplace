import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../../config/axios";
import "./AdminModeration.css";

const DOCS = [
    ["idFront", "Ghana Card (front)"],
    ["idBack", "Ghana Card (back)"],
    ["selfie", "Selfie with card"],
    ["businessDoc", "Business document"]
];

const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
});

/*
 * ID photos are private, so they are fetched with the admin's login.
 * Images are shown as data: URLs because the site's security policy
 * does not allow blob: images. PDFs are offered as a download.
 */
function PrivateDoc({ id, field, label }) {
    const [url, setUrl] = useState(null);
    const [type, setType] = useState("");
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let objectUrl = null;
        let cancelled = false;
        api.get(`/admin/verifications/${id}/file/${field}`, { responseType: "blob" })
            .then(async (response) => {
                const blob = response.data;
                const blobType = blob.type || "";
                const next = blobType === "application/pdf"
                    ? (objectUrl = URL.createObjectURL(blob))
                    : await readAsDataUrl(blob);
                if (cancelled) return;
                setType(blobType);
                setUrl(next);
            })
            .catch(() => !cancelled && setFailed(true));
        return () => {
            cancelled = true;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [id, field]);

    const zoom = () => {
        const win = window.open("", "_blank");
        if (win) {
            win.document.title = label;
            const img = win.document.createElement("img");
            img.src = url;
            img.style.maxWidth = "100%";
            win.document.body.appendChild(img);
        }
    };

    return (
        <div className="km-doc">
            {failed ? (
                <div style={{ height: 180, display: "flex", alignItems: "center", justifyContent: "center" }}>Could not load</div>
            ) : !url ? (
                <div style={{ height: 180, display: "flex", alignItems: "center", justifyContent: "center" }}>Loading…</div>
            ) : type === "application/pdf" ? (
                <div style={{ height: 180, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <a href={url} download={`${field}.pdf`}>Download PDF</a>
                </div>
            ) : (
                <img src={url} alt={label} onClick={zoom} title="Open full size" />
            )}
            <div style={{ marginTop: 6 }}>{label}</div>
        </div>
    );
}

function VerificationsPage() {

    const [status, setStatus] = useState("Pending");
    const [rows, setRows] = useState([]);
    const [counts, setCounts] = useState({ pending: 0, approved: 0, rejected: 0 });
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [selected, setSelected] = useState(null);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            setLoading(true);
            const response = await api.get("/admin/verifications", { params: { status } });
            setRows(response.data?.verifications || []);
            setCounts(response.data?.counts || { pending: 0, approved: 0, rejected: 0 });
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to load requests." });
        } finally {
            setLoading(false);
        }
    }, [status]);

    useEffect(() => { load(); }, [load]);

    const act = async (action) => {
        if (action !== "approve" && !reason.trim()) {
            setNotice({ type: "error", text: "Write a reason the seller will see." });
            return;
        }
        try {
            setBusy(true);
            const response = await api.put(`/admin/verifications/${selected.id}/${action}`, { reason });
            setNotice({ type: "success", text: response.data?.message || "Done." });
            setSelected(null);
            load();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Action failed." });
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="km-page">

            <div className="km-header">
                <div>
                    <h1>🪪 Seller verification</h1>
                    <p className="km-subtitle">Check each seller's Ghana Card and selfie before giving their store the verified badge.</p>
                </div>
                <button className="km-btn ghost" onClick={load}>Refresh</button>
            </div>

            <div className="km-tabs">
                {[
                    ["Pending", `Waiting (${counts.pending})`],
                    ["Approved", `Verified (${counts.approved})`],
                    ["Rejected", `Rejected (${counts.rejected})`]
                ].map(([value, label]) => (
                    <button key={value} className={`km-tab ${status === value ? "active" : ""}`} onClick={() => setStatus(value)}>{label}</button>
                ))}
            </div>

            {notice && <div className={`km-alert ${notice.type}`}>{notice.text}</div>}

            {loading ? (
                <div className="km-empty">Loading…</div>
            ) : rows.length === 0 ? (
                <div className="km-empty">{status === "Pending" ? "No sellers waiting for verification." : "Nothing here yet."}</div>
            ) : (
                <div className="km-grid">
                    {rows.map((row) => (
                        <div className="km-card" key={row.id}>
                            <h3>{row.store?.storeName || "Store removed"}</h3>
                            <p className="km-row"><strong>Name on card:</strong>{row.fullName}</p>
                            <p className="km-row"><strong>Ghana Card:</strong>{row.ghanaCardNumber}</p>
                            <p className="km-row"><strong>Account:</strong>{row.user?.name || "—"} · {row.user?.phone || row.user?.email || ""}</p>
                            {row.user?.name && row.fullName && row.user.name.trim().toLowerCase() !== row.fullName.trim().toLowerCase() && (
                                <span className="km-badge pending">Account name differs from card name</span>
                            )}
                            {row.duplicateCardCount > 0 && (
                                <span className="km-badge rejected">Card number used by {row.duplicateCardCount} other account(s)</span>
                            )}
                            {row.rejectionReason && <p className="km-row"><strong>Reason:</strong>{row.rejectionReason}</p>}
                            <p className="km-muted">Submitted {new Date(row.createdAt).toLocaleString()}</p>
                            <div className="km-actions">
                                <button className="km-btn primary" onClick={() => { setReason(""); setSelected(row); }}>
                                    {row.status === "Pending" ? "Review documents" : "View documents"}
                                </button>
                                {row.store && <Link className="km-btn ghost" to={`/admin/store/${row.store.id}`}>Store</Link>}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {selected && (
                <div className="km-modal-backdrop" onClick={() => !busy && setSelected(null)}>
                    <div className="km-modal wide" onClick={(event) => event.stopPropagation()}>
                        <h2>{selected.store?.storeName} · {selected.fullName}</h2>
                        <p className="km-muted">Ghana Card {selected.ghanaCardNumber}. Check the name and number match the card, the photo matches the selfie, and the card is not edited or expired.</p>

                        <div className="km-docs">
                            {DOCS.filter(([field]) => selected.files?.[field]).map(([field, label]) => (
                                <PrivateDoc key={field} id={selected.id} field={field} label={label} />
                            ))}
                        </div>

                        {selected.status !== "Rejected" && (
                            <div className="km-form">
                                <textarea
                                    className="km-textarea"
                                    placeholder={selected.status === "Pending"
                                        ? "Reason for rejecting (only needed if you reject), e.g. photo is blurry"
                                        : "Reason for removing the verified badge"}
                                    value={reason}
                                    maxLength={1000}
                                    onChange={(event) => setReason(event.target.value)}
                                />
                            </div>
                        )}

                        <div className="km-actions" style={{ marginTop: 12 }}>
                            {selected.status === "Pending" && (
                                <>
                                    <button className="km-btn primary" disabled={busy} onClick={() => act("approve")}>Approve and verify</button>
                                    <button className="km-btn danger" disabled={busy} onClick={() => act("reject")}>Reject</button>
                                </>
                            )}
                            {selected.status === "Approved" && (
                                <button className="km-btn danger" disabled={busy} onClick={() => act("revoke")}>Remove verified badge</button>
                            )}
                            <button className="km-btn ghost" disabled={busy} onClick={() => setSelected(null)}>Close</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default VerificationsPage;
