import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import api from "../config/axios";
import "./Register.css";

function Register() {
    const navigate = useNavigate();
    const [formData, setFormData] = useState({ username: "", email: "", password: "" });
    const [loading, setLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");
    const [params] = useSearchParams();
    /* step 2: the 6-digit code emailed to the person */
    const [codeEmail, setCodeEmail] = useState(() => (params.get("verify") || "").trim().toLowerCase());
    const [code, setCode] = useState("");
    const [info, setInfo] = useState("");

    const handleChange = (event) => {
        const { name, value } = event.target;
        setFormData((previous) => ({ ...previous, [name]: value }));
        setErrorMessage("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        const username = formData.username.trim();
        const email = formData.email.trim().toLowerCase();
        const password = formData.password;

        if (username.length < 3 || username.length > 60) {
            setErrorMessage("Enter a username between 3 and 60 characters.");
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setErrorMessage("Enter a valid email address.");
            return;
        }
        if (password.length < 8) {
            setErrorMessage("Password must be at least 8 characters long.");
            return;
        }

        try {
            setLoading(true);
            const response = await api.post("/auth/register", {
                // The existing mobile backend accepts username as an alias for name.
                username,
                name: username,
                email,
                password,
            });
            if (response.data?.requiresOtp) {
                setCodeEmail(response.data.email || email);
                setInfo(response.data.message);
                return;
            }
            navigate("/login", {
                state: { registrationSuccess: response.data?.message || "Account created. Please log in." },
            });
        } catch (error) {
            setErrorMessage(
                error.response?.data?.message ||
                "Registration failed. Please check your details and try again."
            );
        } finally {
            setLoading(false);
        }
    };

    const confirmCode = async (event) => {
        event.preventDefault();
        const value = code.replace(/\D/g, "");
        if (value.length !== 6) {
            setErrorMessage("Enter the 6-digit code from your email.");
            return;
        }
        try {
            setLoading(true);
            setErrorMessage("");
            const response = await api.post("/auth/register/verify", { email: codeEmail, otp: value });
            navigate("/login", {
                state: { registrationSuccess: response.data?.message || "Account created. Please log in." },
            });
        } catch (error) {
            setCode("");
            setErrorMessage(error.response?.data?.message || "Could not check the code. Please try again.");
        } finally {
            setLoading(false);
        }
    };

    const resendCode = async () => {
        try {
            setLoading(true);
            setErrorMessage("");
            const response = await api.post("/auth/register/resend", { email: codeEmail });
            setInfo(response.data?.message || "A new code has been sent.");
        } catch (error) {
            setErrorMessage(error.response?.data?.message || "Could not send a new code.");
        } finally {
            setLoading(false);
        }
    };

    if (codeEmail) {
        return (
            <div className="register-page">
                <div className="register-card">
                    <h1>Confirm your email</h1>
                    <p>{info || `Enter the 6-digit code we sent to ${codeEmail}.`} Check your spam folder if you can't find it.</p>
                    {errorMessage && <div className="register-error" role="alert">{errorMessage}</div>}
                    <form onSubmit={confirmCode}>
                        <label htmlFor="register-code">Code</label>
                        <input
                            id="register-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            placeholder="6-digit code"
                            value={code}
                            onChange={(event) => { setCode(event.target.value.replace(/\D/g, "")); setErrorMessage(""); }}
                            style={{ fontSize: 22, letterSpacing: 8, textAlign: "center" }}
                            autoFocus
                            required
                        />
                        <button type="submit" disabled={loading}>
                            {loading ? "Checking…" : "Confirm and create account"}
                        </button>
                    </form>
                    <p className="login-link">
                        No code? <button type="button" onClick={resendCode} disabled={loading} style={{ background: "none", border: 0, color: "#0562be", cursor: "pointer", padding: 0, fontWeight: 600 }}>Send a new code</button>
                        {" · "}
                        <button type="button" onClick={() => { setCodeEmail(""); setCode(""); setInfo(""); setErrorMessage(""); }} style={{ background: "none", border: 0, color: "#0562be", cursor: "pointer", padding: 0, fontWeight: 600 }}>Change details</button>
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="register-page">
            <div className="register-card">
                <h1>Create Account</h1>
                <p>Start using KAD Marketplace with your username, email and password. Complete your profile only when you want to sell or create a store.</p>
                {errorMessage && <div className="register-error" role="alert">{errorMessage}</div>}
                <form onSubmit={handleSubmit}>
                    <label htmlFor="register-username">Username</label>
                    <input
                        id="register-username"
                        type="text"
                        name="username"
                        placeholder="Your username or display name"
                        value={formData.username}
                        onChange={handleChange}
                        minLength={3}
                        maxLength={60}
                        autoComplete="username"
                        required
                    />
                    <label htmlFor="register-email">Email address</label>
                    <input
                        id="register-email"
                        type="email"
                        name="email"
                        placeholder="you@example.com"
                        value={formData.email}
                        onChange={handleChange}
                        autoComplete="email"
                        required
                    />
                    <label htmlFor="register-password">Password</label>
                    <input
                        id="register-password"
                        type="password"
                        name="password"
                        placeholder="At least 8 characters"
                        value={formData.password}
                        onChange={handleChange}
                        minLength={8}
                        autoComplete="new-password"
                        required
                    />
                    <button type="submit" disabled={loading}>
                        {loading ? "Creating account…" : "Create Account"}
                    </button>
                </form>
                <p className="login-link">Already have an account? <Link to="/login">Login</Link></p>
            </div>
        </div>
    );
}

export default Register;
