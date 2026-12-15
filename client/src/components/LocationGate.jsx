import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import api from "../config/axios";

/* =========================================================
   LOCATION GATE
   The website only opens after the visitor allows location.
   The location is sent to the server and written to
   Admin > Audit Logs. It is asked once per browser session;
   after sign-in it is sent again so the log names the user.
   Search engine crawlers are let through so Google can still
   read the pages.
========================================================= */

const OK_KEY = "kad_location_ok";
const COORDS_KEY = "kad_location_coords";
const SENT_FOR_KEY = "kad_location_sent_for";

const CRAWLER = /(googlebot|google-inspectiontool|adsbot-google|mediapartners-google|bingbot|duckduckbot|yandex|applebot|facebookexternalhit|twitterbot|linkedinbot|whatsapp|slurp|lighthouse)/i;

const readUserId = () => {
    try {
        return JSON.parse(localStorage.getItem("user") || "null")?.id || null;
    } catch {
        return null;
    }
};

const sendLocation = async (coords, page) => {
    await api.post("/visitor/location", {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        page
    });
    sessionStorage.setItem(SENT_FOR_KEY, String(readUserId() || "guest"));
};

function LocationGate({ children }) {
    const location = useLocation();
    const isCrawler = CRAWLER.test(navigator.userAgent || "");

    const [state, setState] = useState(() => {
        if (isCrawler || sessionStorage.getItem(OK_KEY)) return "ok";
        return "checking";
    });
    const [message, setMessage] = useState("");

    const ask = useCallback(() => {
        if (!("geolocation" in navigator)) {
            setState("unsupported");
            return;
        }
        setState("asking");
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const coords = {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy
                };
                try {
                    await sendLocation(coords, window.location.pathname);
                } catch (error) {
                    /* a blocked address gets its own page from the site gate */
                    if (error.response?.status === 403) {
                        sessionStorage.setItem(OK_KEY, "1");
                        setState("ok");
                        return;
                    }
                    setMessage("We could not save your location. Please try again.");
                    setState("error");
                    return;
                }
                sessionStorage.setItem(COORDS_KEY, JSON.stringify(coords));
                sessionStorage.setItem(OK_KEY, "1");
                setState("ok");
            },
            (error) => {
                if (error.code === 1) {
                    setState("denied");
                } else {
                    setMessage(
                        error.code === 3
                            ? "Finding your location took too long."
                            : "Your device could not find your location. Turn on location (GPS) and try again."
                    );
                    setState("error");
                }
            },
            { enableHighAccuracy: true, timeout: 20000, maximumAge: 5 * 60 * 1000 }
        );
    }, []);

    /* is the rule switched on? */
    useEffect(() => {
        if (state !== "checking") return;
        let cancelled = false;
        api.get("/visitor/rules")
            .then((response) => {
                if (cancelled) return;
                if (response.data?.requireLocation === false) {
                    sessionStorage.setItem(OK_KEY, "1");
                    setState("ok");
                } else {
                    ask();
                }
            })
            .catch((error) => {
                if (cancelled) return;
                /* blocked visitors see the site gate's message instead */
                if (error.response?.status === 403) {
                    setState("ok");
                } else {
                    ask();
                }
            });
        return () => {
            cancelled = true;
        };
    }, [state, ask]);

    /* after sign-in, send the saved location again so the log names the user */
    useEffect(() => {
        if (state !== "ok" || isCrawler) return;
        const userId = readUserId();
        const coords = sessionStorage.getItem(COORDS_KEY);
        if (!userId || !coords) return;
        if (sessionStorage.getItem(SENT_FOR_KEY) === String(userId)) return;
        try {
            sendLocation(JSON.parse(coords), location.pathname).catch(() => {});
        } catch {
            /* ignore bad saved value */
        }
    }, [location.pathname, state, isCrawler]);

    if (state === "ok") return children;

    const box = {
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "linear-gradient(135deg,#eff6ff,#f8fafc)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        fontFamily: "inherit"
    };
    const card = {
        maxWidth: 460,
        width: "100%",
        background: "#fff",
        borderRadius: 18,
        padding: "32px 28px",
        textAlign: "center",
        boxShadow: "0 20px 50px rgba(15,23,42,.12)",
        border: "1px solid #e2e8f0",
        color: "#0f172a"
    };
    const button = {
        marginTop: 18,
        background: "#0562be",
        color: "#fff",
        border: 0,
        borderRadius: 10,
        padding: "13px 26px",
        fontWeight: 700,
        fontSize: 16,
        cursor: "pointer"
    };

    return (
        <div style={box} role="dialog" aria-modal="true" aria-labelledby="kad-location-title">
            <div style={card}>
                <div style={{ fontSize: 46, lineHeight: 1 }} aria-hidden="true">📍</div>
                <h1 id="kad-location-title" style={{ fontSize: 22, margin: "14px 0 10px" }}>
                    Allow location to use KAD Marketplace
                </h1>

                {(state === "checking" || state === "asking") && (
                    <p style={{ color: "#475569", lineHeight: 1.6, margin: 0 }}>
                        For everyone's safety, KAD Marketplace needs your location before it opens.
                        Please tap <strong>Allow</strong> when your browser asks.
                    </p>
                )}

                {state === "denied" && (
                    <>
                        <p style={{ color: "#b91c1c", lineHeight: 1.6, margin: 0, fontWeight: 600 }}>
                            Location is blocked for this site.
                        </p>
                        <p style={{ color: "#475569", lineHeight: 1.6, margin: "10px 0 0" }}>
                            Tap the lock or settings icon next to the web address, set
                            <strong> Location</strong> to <strong>Allow</strong>, then press the button below.
                        </p>
                        <button type="button" style={button} onClick={() => window.location.reload()}>
                            I have allowed location
                        </button>
                    </>
                )}

                {state === "error" && (
                    <>
                        <p style={{ color: "#b45309", lineHeight: 1.6, margin: 0 }}>{message}</p>
                        <button type="button" style={button} onClick={ask}>Try again</button>
                    </>
                )}

                {state === "unsupported" && (
                    <p style={{ color: "#b91c1c", lineHeight: 1.6, margin: 0 }}>
                        This browser cannot share location. Please open KAD Marketplace in Chrome, Safari or Firefox.
                    </p>
                )}

                <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 20, marginBottom: 0 }}>
                    Your location is only used for security and is kept in our records.
                </p>
            </div>
        </div>
    );
}

export default LocationGate;
