import { useCallback, useEffect, useState } from "react";
import api from "../../config/axios";
import "./BlockedIps.css";

/* =========================================================
   ACCESS CODES (main super admin only)
   - every staff member with an admin role
   - set, generate or remove their personal admin access code
     (a code is shown once; only a scrambled copy is kept)
   - security rules switches
========================================================= */

const RULES = [
    { key: "requireEmailVerification", label: "New accounts must confirm their email", help: "A link is emailed at sign-up. The account cannot sign in until it is opened." },
    { key: "oneAccountPerIp", label: "One account per internet connection (IP)", help: "Warning: many phones on the same mobile network can share one IP, so some real people may be refused." },
    { key: "oneAccountPerPhone", label: "One account per phone number", help: "0241234567 and +233 24 123 4567 count as the same number." },
    { key: "blockVpnAndProxies", label: "Block VPN, proxy, Tor and hosting addresses", help: "Blocked on the first visit and added to Blocked IPs. Google and Bing crawlers are still let in." },
    { key: "blockPrivateIps", label: "Block private network addresses", help: "Addresses like 10.x, 172.16.x and 192.168.x." },
    { key: "requireLocation", label: "Website asks for location before it opens", help: "The location goes to Audit Logs as LOCATION_SHARED." }
];

function AccessCodes() {
    const [staff, setStaff] = useState([]);
    const [rules, setRules] = useState(null);
    const [reputation, setReputation] = useState(null);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [shown, setShown] = useState(null); // { id, name, code }
    const [drafts, setDrafts] = useState({});
    const [busy, setBusy] = useState("");
    const [trusted, setTrusted] = useState([]);
    const [yourIp, setYourIp] = useState("");
    const [trustDraft, setTrustDraft] = useState("");

    const show = (type, text) => {
        setNotice({ type, text });
        window.clearTimeout(show.timer);
        show.timer = window.setTimeout(() => setNotice(null), 8000);
    };

    const load = useCallback(async () => {
        try {
            const [staffResponse, rulesResponse] = await Promise.all([
                api.get("/admin-access/staff"),
                api.get("/admin-access/rules")
            ]);
            setStaff(staffResponse.data.staff || []);
            setRules(rulesResponse.data.rules || null);
            setReputation(rulesResponse.data.ipReputation || null);
            try {
                const trustedResponse = await api.get("/admin-access/trusted-ips");
                setTrusted(trustedResponse.data.trusted || []);
                setYourIp(trustedResponse.data.yourIp || "");
            } catch {
                /* older server: no trusted list yet */
            }
        } catch (error) {
            show("error", error.response?.data?.message || "Could not load access codes.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const setCode = async (person, generate) => {
        const code = (drafts[person.id] || "").trim();
        if (!generate && !/^\d{4,8}$/.test(code)) {
            show("error", "Type a code of 4 to 8 digits, or press Generate.");
            return;
        }
        if (person.isOwner && !window.confirm("This changes YOUR OWN access code. The new code will be shown once on this page, so be ready to write it down. Continue?")) return;
        setBusy(`code-${person.id}`);
        try {
            const response = await api.put(`/admin-access/staff/${person.id}/code`, generate ? { generate: true } : { code });
            /* own code changed: keep this session open with the new pass */
            if (response.data.adminCodeToken) sessionStorage.setItem("kad_admin_code", response.data.adminCodeToken);
            setShown({ id: person.id, name: person.name, code: response.data.code });
            setDrafts((current) => ({ ...current, [person.id]: "" }));
            show("success", response.data.message);
            await load();
        } catch (error) {
            show("error", error.response?.data?.message || "Could not set the code.");
        } finally {
            setBusy("");
        }
    };

    const resetAuthenticator = async (person) => {
        if (!window.confirm(`Reset ${person.name}'s authenticator app? Their sign-in codes will go by email until they set it up again.`)) return;
        setBusy(`totp-${person.id}`);
        try {
            const response = await api.delete(`/admin-access/staff/${person.id}/authenticator`);
            show("success", response.data.message);
            await load();
        } catch (error) {
            show("error", error.response?.data?.message || "Could not reset it.");
        } finally {
            setBusy("");
        }
    };

    const removeCode = async (person) => {
        if (!window.confirm(`Remove ${person.name}'s access code? They will not be able to open the admin panel.`)) return;
        setBusy(`remove-${person.id}`);
        try {
            const response = await api.delete(`/admin-access/staff/${person.id}/code`);
            show("success", response.data.message);
            await load();
        } catch (error) {
            show("error", error.response?.data?.message || "Could not remove the code.");
        } finally {
            setBusy("");
        }
    };

    const toggleRule = async (key, value) => {
        setBusy(`rule-${key}`);
        try {
            const response = await api.put("/admin-access/rules", { [key]: value });
            setRules(response.data.rules);
            show("success", "Security rule saved.");
        } catch (error) {
            show("error", error.response?.data?.message || "Could not save the rule.");
        } finally {
            setBusy("");
        }
    };

    const addTrusted = async (ip) => {
        setBusy("trust-add");
        try {
            const response = await api.post("/admin-access/trusted-ips", { ip, label: ip === yourIp ? "My connection" : "" });
            setTrusted(response.data.trusted || []);
            setTrustDraft("");
            show("success", `${response.data.ip} is now trusted and will never be blocked.`);
        } catch (error) {
            show("error", error.response?.data?.message || "Could not add the address.");
        } finally {
            setBusy("");
        }
    };

    const removeTrusted = async (ip) => {
        if (!window.confirm(`Stop trusting ${ip}?`)) return;
        setBusy(`trust-${ip}`);
        try {
            const response = await api.delete(`/admin-access/trusted-ips/${encodeURIComponent(ip)}`);
            setTrusted(response.data.trusted || []);
            show("success", `${ip} is no longer trusted.`);
        } catch (error) {
            show("error", error.response?.data?.message || "Could not remove the address.");
        } finally {
            setBusy("");
        }
    };

    const saveAttempts = async (value) => {
        setBusy("rule-maxFailedLogins");
        try {
            const response = await api.put("/admin-access/rules", { maxFailedLogins: Number(value) });
            setRules(response.data.rules);
            show("success", "Security rule saved.");
        } catch (error) {
            show("error", error.response?.data?.message || "Could not save the rule.");
        } finally {
            setBusy("");
        }
    };

    return (
        <div className="blocked-ips">
            <div className="bip-header">
                <div>
                    <h1>Access Codes</h1>
                    <p>
                        Everyone with an admin role needs their own code before any admin page opens.
                        Only you, the main super admin, can see this page. Codes are shown once when you set them,
                        so give each code to the person privately. Changing or removing a code signs that person out
                        of the admin panel.
                    </p>
                </div>
            </div>

            {notice && <div className={`bip-notice ${notice.type}`}>{notice.text}</div>}

            {shown && (
                <div className="bip-card" style={{ borderColor: "#bbf7d0", background: "#f0fdf4", marginBottom: 20 }}>
                    <h2>New code for {shown.name}</h2>
                    <p className="bip-help">Write it down or send it privately now. It will not be shown again.</p>
                    <code style={{ fontSize: 30, letterSpacing: 8, fontWeight: 800, color: "#166534" }}>{shown.code}</code>
                    <div>
                        <button type="button" className="bip-secondary" onClick={() => setShown(null)}>Done</button>
                    </div>
                </div>
            )}

            <div className="bip-card" style={{ marginBottom: 20 }}>
                <h2>Trusted addresses</h2>
                <p className="bip-help">
                    Addresses on this list are never blocked: not by wrong passwords, not by the VPN check and not by
                    Blocked IPs. Add your own home and phone connections so an attacker can never lock you out.
                    {yourIp && <> You are connected from <strong>{yourIp}</strong>.</>}
                    {" "}Mobile data addresses can change; add the new one when that happens.
                </p>
                {yourIp && !trusted.some((row) => row.ip === yourIp) && (
                    <button type="button" className="bip-secondary" disabled={Boolean(busy)} onClick={() => addTrusted(yourIp)} style={{ marginBottom: 12 }}>
                        Trust my current address ({yourIp})
                    </button>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                    <input
                        value={trustDraft}
                        onChange={(event) => setTrustDraft(event.target.value)}
                        placeholder="Another address, e.g. 154.160.1.20"
                        aria-label="Address to trust"
                        style={{ flex: "1 1 200px", padding: "8px 10px", borderRadius: 6, border: "1px solid #cbd5e1" }}
                    />
                    <button type="button" className="bip-secondary" disabled={Boolean(busy) || !trustDraft.trim()} onClick={() => addTrusted(trustDraft.trim())}>
                        Add
                    </button>
                </div>
                {trusted.length === 0 ? (
                    <p className="bip-empty">No trusted addresses yet.</p>
                ) : (
                    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                        {trusted.map((row) => (
                            <li key={row.ip} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}>
                                <span>
                                    <strong>{row.ip}</strong>
                                    {row.ip === yourIp && <span className="bip-tag you" style={{ marginLeft: 6 }}>You</span>}
                                    {row.label && <small className="bip-sub">{row.label}</small>}
                                </span>
                                {!row.fromEnv && (
                                    <button type="button" className="bip-secondary" disabled={Boolean(busy)} onClick={() => removeTrusted(row.ip)}>Remove</button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="bip-card" style={{ marginBottom: 20 }}>
                <h2>Staff with admin roles</h2>
                {loading ? (
                    <p className="bip-help">Loading...</p>
                ) : staff.length === 0 ? (
                    <p className="bip-empty">Nobody has an admin role yet.</p>
                ) : (
                    <div className="bip-table-wrap">
                        <table className="bip-table" data-no-stack="true">
                            <thead>
                                <tr>
                                    <th>Person</th>
                                    <th>Roles</th>
                                    <th>Code</th>
                                    <th className="bip-action">Set code</th>
                                </tr>
                            </thead>
                            <tbody>
                                {staff.map((person) => (
                                    <tr key={person.id}>
                                        <td data-label="Person">
                                            <strong>{person.name}</strong>
                                            {person.isOwner && <span className="bip-tag you">You</span>}
                                            {person.status === "blocked" && <span className="bip-tag">Blocked</span>}
                                            <small className="bip-sub">{person.email}</small>
                                        </td>
                                        <td data-label="Roles">{person.roles.join(", ") || "-"}</td>
                                        <td data-label="Code">
                                            {person.hasCode
                                                ? <span style={{ color: "#166534", fontWeight: 600 }}>Code set</span>
                                                : <span className="bip-bad">No code</span>}
                                            <small className="bip-sub">
                                                {person.authenticator ? "Authenticator app on" : "Sign-in codes by email"}
                                                {person.authenticator && !person.isOwner && (
                                                    <>
                                                        {" "}
                                                        <button type="button" className="bip-secondary" style={{ padding: "2px 8px", fontSize: 12 }} disabled={Boolean(busy)} onClick={() => resetAuthenticator(person)}>Reset</button>
                                                    </>
                                                )}
                                            </small>
                                        </td>
                                        <td data-label="Set code" className="bip-action">
                                            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    maxLength={8}
                                                    placeholder="4-8 digits"
                                                    value={drafts[person.id] || ""}
                                                    onChange={(event) => setDrafts((current) => ({ ...current, [person.id]: event.target.value.replace(/\D/g, "") }))}
                                                    style={{ width: 110, padding: "7px 10px", border: "1px solid #cbd5e1", borderRadius: 6 }}
                                                    aria-label={`New code for ${person.name}`}
                                                />
                                                <button type="button" className="bip-secondary" disabled={Boolean(busy)} onClick={() => setCode(person, false)}>Save</button>
                                                <button type="button" className="bip-secondary" disabled={Boolean(busy)} onClick={() => setCode(person, true)}>Generate</button>
                                                {person.hasCode && !person.isOwner && (
                                                    <button type="button" className="bip-danger" disabled={Boolean(busy)} onClick={() => removeCode(person)}>Remove</button>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div className="bip-card">
                <h2>Security rules</h2>
                <p className="bip-help">
                    These protect the whole website and the mobile app. Switch one off only if it stops real customers.
                    Every change is written to Audit Logs.
                </p>
                {!rules ? (
                    <p className="bip-help">Loading...</p>
                ) : (
                    <>
                        {RULES.map((rule) => (
                            <label key={rule.key} className="bip-check" style={{ alignItems: "flex-start", whiteSpace: "normal", padding: "10px 0", borderBottom: "1px solid #f1f5f9" }}>
                                <input
                                    type="checkbox"
                                    checked={Boolean(rules[rule.key])}
                                    disabled={busy === `rule-${rule.key}`}
                                    onChange={(event) => toggleRule(rule.key, event.target.checked)}
                                    style={{ marginTop: 3 }}
                                />
                                <span>
                                    <strong>{rule.label}</strong>
                                    <small className="bip-sub">{rule.help}</small>
                                </span>
                            </label>
                        ))}
                        <label className="bip-check" style={{ whiteSpace: "normal", padding: "10px 0" }}>
                            <span><strong>Block an address after</strong></span>
                            <select
                                value={rules.maxFailedLogins}
                                disabled={busy === "rule-maxFailedLogins"}
                                onChange={(event) => saveAttempts(event.target.value)}
                                style={{ padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1" }}
                            >
                                {[0, 3, 5, 10].map((value) => (
                                    <option key={value} value={value}>{value === 0 ? "never" : value}</option>
                                ))}
                            </select>
                            <span>wrong sign-in tries (password, login code, reset code, access code) in 24 hours</span>
                        </label>
                        {reputation && (
                            <p className="bip-help" style={{ marginTop: 8 }}>
                                VPN and attacker lists: {Number(reputation.listRanges).toLocaleString()} address ranges loaded
                                {reputation.listsLoadedAt ? ` (${new Date(reputation.listsLoadedAt).toLocaleString()})` : " (still loading)"}.
                                Other addresses are checked with {reputation.lookupService}.
                            </p>
                        )}
                    </>
                )}
            </div>
        </div>
    );
}

export default AccessCodes;
