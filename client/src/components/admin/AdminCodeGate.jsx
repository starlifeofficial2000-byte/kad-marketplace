import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../config/axios";

/* =========================================================
   ADMIN ACCESS CODE GATE
   No admin page opens until the staff member types their
   personal access code (given by the super admin on
   Admin > Access Codes). The pass lasts 12 hours in this
   browser tab. 3 wrong codes block the network.
========================================================= */

const ADMIN_CODE_KEY = "kad_admin_code";
export const OWNER_KEY = "kad_admin_owner";

function AdminCodeGate({ children }) {
    const navigate = useNavigate();
    const [hasPass, setHasPass] = useState(() => Boolean(sessionStorage.getItem(ADMIN_CODE_KEY)));
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [noCode, setNoCode] = useState(false);

    /* the server says the pass is missing, expired or the code changed */
    useEffect(() => {
        const reset = () => {
            setHasPass(false);
            setCode("");
        };
        window.addEventListener("kad:admin-code-required", reset);
        return () => window.removeEventListener("kad:admin-code-required", reset);
    }, []);

    /* does this person have a code at all? is this the main super admin? */
    useEffect(() => {
        let cancelled = false;
        api.get("/admin-access/status")
            .then((response) => {
                if (cancelled) return;
                if (response.data?.isOwner) sessionStorage.setItem(OWNER_KEY, "1");
                else sessionStorage.removeItem(OWNER_KEY);
                setNoCode(response.data?.hasCode === false);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [hasPass]);

    const submit = async (event) => {
        event.preventDefault();
        const value = code.replace(/\D/g, "");
        if (!value) return;
        setBusy(true);
        setError("");
        try {
            const response = await api.post("/admin-access/verify", { code: value });
            sessionStorage.setItem(ADMIN_CODE_KEY, response.data.adminCodeToken);
            setHasPass(true);
        } catch (requestError) {
            const data = requestError.response?.data || {};
            if (data.code === "NO_ADMIN_CODE") setNoCode(true);
            setError(data.message || "Could not check the code. Please try again.");
            setCode("");
        } finally {
            setBusy(false);
        }
    };

    if (hasPass) return children;

    return (
        <div
            style={{
                minHeight: "100vh",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "linear-gradient(135deg,#0f172a,#1e3a8a)",
                padding: 24,
                fontFamily: "inherit"
            }}
        >
            <form
                onSubmit={submit}
                style={{
                    width: "100%",
                    maxWidth: 400,
                    background: "#fff",
                    borderRadius: 18,
                    padding: "32px 28px",
                    boxShadow: "0 25px 60px rgba(0,0,0,.35)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                    color: "#0f172a"
                }}
            >
                <div style={{ fontSize: 40, textAlign: "center" }} aria-hidden="true">🔐</div>
                <h1 style={{ margin: 0, fontSize: 22, textAlign: "center" }}>Admin access code</h1>
                <p style={{ margin: 0, color: "#475569", textAlign: "center", lineHeight: 1.5, fontSize: 14 }}>
                    {noCode
                        ? "You do not have an admin access code yet. Ask the super admin to give you one on the Access Codes page."
                        : "Enter your personal access code to open the admin panel."}
                </p>
                <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    autoFocus
                    maxLength={8}
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                    placeholder="••••"
                    disabled={busy}
                    aria-label="Admin access code"
                    style={{
                        padding: 14,
                        fontSize: 24,
                        letterSpacing: 10,
                        textAlign: "center",
                        border: "1px solid #cbd5e1",
                        borderRadius: 10,
                        color: "#0f172a",
                        background: "#fff"
                    }}
                />
                {error && (
                    <div role="alert" style={{ background: "#fee2e2", color: "#991b1b", borderRadius: 8, padding: "10px 12px", fontSize: 14 }}>
                        {error}
                    </div>
                )}
                <button
                    type="submit"
                    disabled={busy || !code}
                    style={{
                        background: "#0562be",
                        color: "#fff",
                        border: 0,
                        borderRadius: 10,
                        padding: "13px 16px",
                        fontWeight: 700,
                        fontSize: 16,
                        cursor: "pointer",
                        opacity: busy || !code ? 0.7 : 1
                    }}
                >
                    {busy ? "Checking..." : "Open admin panel"}
                </button>
                <button
                    type="button"
                    onClick={() => navigate("/")}
                    style={{ background: "none", border: 0, color: "#64748b", cursor: "pointer", fontSize: 14 }}
                >
                    Back to the website
                </button>
                <p style={{ margin: 0, color: "#94a3b8", fontSize: 12, textAlign: "center" }}>
                    3 wrong codes block your network.
                </p>
            </form>
        </div>
    );
}

export default AdminCodeGate;
