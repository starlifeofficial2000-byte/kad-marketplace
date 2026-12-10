import { useEffect, useState } from "react";
import api from "../config/axios";
import "./admin/AdminModeration.css";

const FILES = [
    ["idFront", "Ghana Card – front", true, "image/*"],
    ["idBack", "Ghana Card – back", true, "image/*"],
    ["selfie", "A selfie holding your Ghana Card", true, "image/*"],
    ["businessDoc", "Business registration document (optional)", false, "image/*,application/pdf"]
];

function SellerVerification() {

    const [state, setState] = useState(null);
    const [loading, setLoading] = useState(true);
    const [fullName, setFullName] = useState("");
    const [cardNumber, setCardNumber] = useState("");
    const [files, setFiles] = useState({});
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const load = async () => {
        try {
            setLoading(true);
            const response = await api.get("/verification/me");
            setState(response.data);
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to load your verification status." });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(); }, []);

    const submit = async (event) => {
        event.preventDefault();
        const missing = FILES.filter(([field, , required]) => required && !files[field]);
        if (missing.length) {
            setNotice({ type: "error", text: "Add the front and back of your Ghana Card and your selfie." });
            return;
        }
        const data = new FormData();
        data.append("fullName", fullName);
        data.append("ghanaCardNumber", cardNumber);
        Object.entries(files).forEach(([field, file]) => file && data.append(field, file));
        try {
            setBusy(true);
            const response = await api.post("/verification", data, { headers: { "Content-Type": "multipart/form-data" } });
            setNotice({ type: "success", text: response.data?.message || "Documents sent." });
            setFiles({});
            load();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to send your documents." });
        } finally {
            setBusy(false);
        }
    };

    if (loading) return <div className="km-page"><div className="km-empty">Loading…</div></div>;

    const verification = state?.verification;
    const canSubmit = state?.store && !state?.verified && verification?.status !== "Pending";

    return (
        <div className="km-page">
            <div className="km-header">
                <div>
                    <h1>✅ Get verified</h1>
                    <p className="km-subtitle">Verified stores get a badge that tells buyers a real, checked person runs the store.</p>
                </div>
            </div>

            {notice && <div className={`km-alert ${notice.type}`}>{notice.text}</div>}

            {!state?.store && (
                <div className="km-empty">Create your store first (My Store), then come back here to get verified.</div>
            )}

            {state?.verified && (
                <div className="km-card">
                    <h3>Your store is verified 🎉</h3>
                    <p className="km-row">Buyers now see the verified badge on {state.store.storeName} and your listings.</p>
                </div>
            )}

            {!state?.verified && verification?.status === "Pending" && (
                <div className="km-card">
                    <h3>Documents under review</h3>
                    <p className="km-row">We received your documents on {new Date(verification.createdAt).toLocaleDateString()}. You will get a notification once an admin has checked them.</p>
                    <span className="km-badge pending">Waiting for review</span>
                </div>
            )}

            {!state?.verified && verification?.status === "Rejected" && (
                <div className="km-alert error">
                    Your last request was not approved{verification.rejectionReason ? `: ${verification.rejectionReason.replace(/[.\s]+$/, "")}.` : "."} Fix the issue and send your documents again below.
                </div>
            )}

            {canSubmit && (
                <form className="km-card km-form" onSubmit={submit} style={{ maxWidth: 640 }}>
                    <h3>Send your documents</h3>
                    <p className="km-muted">Your documents are private. Only KAD admins can see them, and they are used only to confirm who you are.</p>
                    <label>
                        Full name (exactly as on your Ghana Card)
                        <input className="km-input" required maxLength={255} value={fullName} onChange={(event) => setFullName(event.target.value)} />
                    </label>
                    <label>
                        Ghana Card number
                        <input className="km-input" required placeholder="GHA-123456789-0" value={cardNumber} onChange={(event) => setCardNumber(event.target.value.toUpperCase())} />
                    </label>
                    {FILES.map(([field, label, , accept]) => (
                        <label key={field}>
                            {label}
                            <input
                                type="file"
                                accept={accept}
                                onChange={(event) => setFiles((current) => ({ ...current, [field]: event.target.files?.[0] || null }))}
                            />
                        </label>
                    ))}
                    <p className="km-muted">Photos must be clear, show all four corners of the card, and be 5MB or smaller.</p>
                    <div className="km-actions">
                        <button className="km-btn primary" type="submit" disabled={busy}>{busy ? "Sending…" : "Send for review"}</button>
                    </div>
                </form>
            )}
        </div>
    );
}

export default SellerVerification;
