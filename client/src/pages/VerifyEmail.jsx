import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../config/axios";
import "./Login.css";

/* =========================================================
   VERIFY EMAIL
   Opened from the link in the sign-up email:
   /verify-email?token=...
   Also lets the visitor ask for a new link.
========================================================= */

function VerifyEmail() {
    const [params] = useSearchParams();
    const token = params.get("token") || "";
    const started = useRef(false);

    const [state, setState] = useState(token ? "working" : "resend");
    const [message, setMessage] = useState("");
    const [email, setEmail] = useState(params.get("email") || "");
    const [sending, setSending] = useState(false);

    useEffect(() => {
        if (!token || started.current) return;
        started.current = true;
        api.post("/auth/verify-email", { token })
            .then((response) => {
                setMessage(response.data?.message || "Your email is confirmed.");
                setState("done");
            })
            .catch((error) => {
                setMessage(error.response?.data?.message || "This confirmation link is not valid.");
                if (error.response?.data?.email) setEmail(error.response.data.email);
                setState("failed");
            });
    }, [token]);

    const resend = async (event) => {
        event.preventDefault();
        if (!email.trim()) return;
        setSending(true);
        try {
            const response = await api.post("/auth/resend-verification", { email: email.trim().toLowerCase() });
            setMessage(response.data?.message || "A new link has been sent.");
            setState("sent");
        } catch (error) {
            setMessage(error.response?.data?.message || "Could not send a new link.");
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="login-page">
            <div className="login-card">
                <h1>Confirm your email</h1>

                {state === "working" && <p>Confirming your email...</p>}

                {state === "done" && (
                    <>
                        <p>{message}</p>
                        <Link to="/login" className="verify-email-button">
                            <button type="button">Sign in</button>
                        </Link>
                    </>
                )}

                {state === "sent" && <p>{message}</p>}

                {(state === "failed" || state === "resend") && (
                    <>
                        <p>
                            {state === "failed"
                                ? message
                                : "Enter your email address to get a new confirmation link."}
                        </p>
                        <form onSubmit={resend}>
                            <input
                                type="email"
                                placeholder="Email Address"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                autoComplete="email"
                                disabled={sending}
                                required
                            />
                            <button type="submit" disabled={sending}>
                                {sending ? "Sending..." : "Send a new link"}
                            </button>
                        </form>
                        <p style={{ marginTop: 14 }}>
                            <Link to="/login">Back to sign in</Link>
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}

export default VerifyEmail;
