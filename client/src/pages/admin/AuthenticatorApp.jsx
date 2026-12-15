import { useEffect, useState } from "react";
import api from "../../config/axios";
import "./BlockedIps.css";

/* =========================================================
   AUTHENTICATOR APP (every staff member, own account)
   After it is on, signing in asks for the app's 6-digit
   code instead of a code sent by email.
========================================================= */

function AuthenticatorApp() {
    const [enabled, setEnabled] = useState(null);
    const [setup, setSetup] = useState(null); // { qr, secret }
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const show = (type, text) => setNotice({ type, text });

    useEffect(() => {
        api.get("/admin-access/authenticator")
            .then((response) => setEnabled(Boolean(response.data.enabled)))
            .catch((error) => show("error", error.response?.data?.message || "Could not load."));
    }, []);

    const start = async () => {
        setBusy(true);
        try {
            const response = await api.post("/admin-access/authenticator/start");
            setSetup({ qr: response.data.qr, secret: response.data.secret });
            setCode("");
            setNotice(null);
        } catch (error) {
            show("error", error.response?.data?.message || "Could not start.");
        } finally {
            setBusy(false);
        }
    };

    const confirm = async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
            const response = await api.post("/admin-access/authenticator/confirm", { code: code.trim() });
            setEnabled(true);
            setSetup(null);
            setCode("");
            show("success", response.data.message);
        } catch (error) {
            show("error", error.response?.data?.message || "That code is not right.");
        } finally {
            setBusy(false);
        }
    };

    const disable = async (event) => {
        event.preventDefault();
        if (!window.confirm("Turn off the authenticator app? Sign-in codes will come by email again.")) return;
        setBusy(true);
        try {
            const response = await api.post("/admin-access/authenticator/disable", { code: code.trim() });
            setEnabled(false);
            setCode("");
            show("success", response.data.message);
        } catch (error) {
            show("error", error.response?.data?.message || "Could not turn it off.");
        } finally {
            setBusy(false);
        }
    };

    const codeInput = (
        <input
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="6-digit code"
            aria-label="Code from the authenticator app"
            style={{ padding: "10px 12px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 20, letterSpacing: 6, width: 170 }}
        />
    );

    return (
        <div className="blocked-ips">
            <div className="bip-header">
                <div>
                    <h1>Authenticator App</h1>
                    <p>
                        With an authenticator app (Google Authenticator, Microsoft Authenticator, Authy or 2FAS), signing in
                        asks for a 6-digit code from your phone instead of a code sent by email. Someone who gets into your
                        email still cannot sign in.
                    </p>
                </div>
            </div>

            {notice && <div className={`bip-notice ${notice.type}`}>{notice.text}</div>}

            <div className="bip-card">
                {enabled === null ? (
                    <p className="bip-help">Loading...</p>
                ) : enabled ? (
                    <>
                        <h2>Authenticator app is ON</h2>
                        <p className="bip-help">
                            To move it to a new phone, turn it off here with a current code, then set it up again.
                            Lost your phone? The main super admin can reset it on Access Codes.
                        </p>
                        <form onSubmit={disable} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                            {codeInput}
                            <button type="submit" className="bip-secondary" disabled={busy || code.length !== 6}>Turn off</button>
                        </form>
                    </>
                ) : setup ? (
                    <>
                        <h2>1. Scan this with the app</h2>
                        <p className="bip-help">In the app press + (Add account), then Scan a QR code.</p>
                        <img src={setup.qr} alt="QR code for the authenticator app" width={220} height={220} style={{ display: "block", margin: "8px 0" }} />
                        <p className="bip-help">
                            Can't scan? Choose "Enter a setup key" and type: <strong style={{ letterSpacing: 1 }}>{setup.secret}</strong>
                        </p>
                        <h2 style={{ marginTop: 16 }}>2. Type the 6-digit code the app shows</h2>
                        <form onSubmit={confirm} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                            {codeInput}
                            <button type="submit" className="bip-secondary" disabled={busy || code.length !== 6}>Turn on</button>
                        </form>
                    </>
                ) : (
                    <>
                        <h2>Authenticator app is OFF</h2>
                        <p className="bip-help">Sign-in codes come by email. Install an authenticator app on your phone first.</p>
                        <button type="button" className="bip-secondary" disabled={busy} onClick={start}>Set up authenticator app</button>
                    </>
                )}
            </div>
        </div>
    );
}

export default AuthenticatorApp;
