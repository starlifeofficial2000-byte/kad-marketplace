import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";

import api from "../config/axios";

/* =========================================================
   SITE GATE
   Applies two Admin > Settings options on the website:
   - Maintenance Mode: visitors see a "back soon" page.
     Admin staff, the admin panel and sign-in pages still work.
   - Allow Guest Browsing (off): signed-out visitors are sent
     to Login.
========================================================= */

const OPEN_PATHS = [
    "/login",
    "/register",
    "/forgot-password",
    "/verify-reset",
    "/reset-password",
    "/verify-login-otp",
    "/verify-email",
    "/about",
    "/contact",
    "/privacy-policy",
    "/payment-success",
    "/payment-failed",
    "/promotion-success"
];

const isOpenPath = (path) =>
    path.startsWith("/admin") ||
    OPEN_PATHS.some(
        (open) => path === open || path.startsWith(`${open}/`)
    );

const readUser = () => {
    try {
        return JSON.parse(localStorage.getItem("user") || "null");
    } catch {
        return null;
    }
};

const isStaff = (user) => {
    if (!user) return false;
    const role = String(user.role || "").toLowerCase();
    if (role === "admin" || role === "super admin") return true;
    return Array.isArray(user.permissions) && user.permissions.length > 0;
};

function SiteGate() {

    const location = useLocation();

    const [site, setSite] = useState(null);

    useEffect(() => {
        let cancelled = false;
        api.get("/settings/public")
            .then((response) => {
                if (!cancelled) {
                    setSite(response.data?.settings || {});
                }
            })
            .catch((error) => {
                if (!cancelled && error.response?.data?.code === "IP_BLOCKED") {
                    setSite({ ip_blocked: true, message: error.response.data.message });
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    if (!site) return null;

    /* Admin > Blocked IPs: this visitor's address is blocked */
    if (site.ip_blocked) {
        return (
            <div
                role="alert"
                style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 100000,
                    background: "#f8fafc",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "24px",
                    textAlign: "center",
                    fontFamily: "inherit"
                }}
            >
                <div style={{ maxWidth: 460 }}>
                    <div style={{ fontSize: 48 }}>⛔</div>
                    <h1 style={{ margin: "12px 0 8px", color: "#0f172a" }}>Access blocked</h1>
                    <p style={{ color: "#475569", lineHeight: 1.6 }}>{site.message}</p>
                </div>
            </div>
        );
    }

    const path = location.pathname;

    if (isOpenPath(path)) return null;

    const signedIn = Boolean(localStorage.getItem("token"));

    if (site.maintenance_mode === true && !isStaff(readUser())) {
        return (
            <div
                role="alert"
                style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 100000,
                    background: "#f8fafc",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "24px",
                    textAlign: "center",
                    fontFamily: "inherit"
                }}
            >
                <div style={{ maxWidth: 460 }}>
                    <div style={{ fontSize: 48 }}>🛠️</div>
                    <h1 style={{ margin: "12px 0 8px", color: "#0f172a" }}>
                        {site.marketplace_name || "KAD Marketplace"} will be back soon
                    </h1>
                    <p style={{ color: "#475569", lineHeight: 1.6 }}>
                        We are doing some maintenance right now. Please check
                        back in a little while.
                    </p>
                    {site.support_email && (
                        <p style={{ color: "#475569" }}>
                            Need help? Email {site.support_email}
                        </p>
                    )}
                </div>
            </div>
        );
    }

    if (site.allow_guest_browsing === false && !signedIn) {
        return (
            <Navigate
                to="/login"
                replace
                state={{ from: path }}
            />
        );
    }

    return null;
}

export default SiteGate;
