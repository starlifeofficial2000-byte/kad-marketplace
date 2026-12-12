import { useCallback, useEffect, useMemo, useState } from "react";
import api from "../../config/axios";
import "./BlockedIps.css";

/* =========================================================
   BLOCKED IPS
   - addresses seen in login history and audit logs (30 days)
   - one tap block / unblock
   - add an address by hand with an optional reason
   The server never lets an admin block their own address.
========================================================= */

const formatWhen = (value) =>
    value
        ? new Date(value).toLocaleString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        })
        : "-";

const userLabel = (user) => user?.name || user?.email || `User #${user?.id}`;

function BlockedIps() {

    const [data, setData] = useState({ blocked: [], seen: [], myIp: "", days: 30 });
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [busy, setBusy] = useState("");
    const [filter, setFilter] = useState("");
    const [onlySuspicious, setOnlySuspicious] = useState(false);
    const [form, setForm] = useState({ ip: "", reason: "" });

    const show = (type, text) => {
        setNotice({ type, text });
        window.clearTimeout(show.timer);
        show.timer = window.setTimeout(() => setNotice(null), 6000);
    };

    const load = useCallback(async () => {
        try {
            const response = await api.get("/admin/blocked-ips");
            setData({
                blocked: response.data.blocked || [],
                seen: response.data.seen || [],
                myIp: response.data.myIp || "",
                days: response.data.days || 30
            });
        } catch (error) {
            show("error", error.response?.data?.message || "Could not load IP addresses.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const blockIp = async (ip, reason) => {
        setBusy(ip);
        try {
            const response = await api.post("/admin/blocked-ips", { ip, reason });
            show("success", response.data.message || `${ip} blocked.`);
            await load();
            return true;
        } catch (error) {
            show("error", error.response?.data?.message || "Could not block that address.");
            return false;
        } finally {
            setBusy("");
        }
    };

    const unblock = async (row) => {
        if (!window.confirm(`Unblock ${row.ip}? Visitors from this address will be able to use KAD again.`)) return;
        setBusy(row.ip);
        try {
            const response = await api.delete(`/admin/blocked-ips/${row.id}`);
            show("success", response.data.message || `${row.ip} unblocked.`);
            await load();
        } catch (error) {
            show("error", error.response?.data?.message || "Could not unblock that address.");
        } finally {
            setBusy("");
        }
    };

    const quickBlock = (item) => {
        const suggested = item.failedLogins > 0
            ? `${item.failedLogins} failed login${item.failedLogins === 1 ? "" : "s"}`
            : "";
        const reason = window.prompt(`Block ${item.ip}?\n\nReason (optional):`, suggested);
        if (reason === null) return;
        blockIp(item.ip, reason);
    };

    const submitManual = async (event) => {
        event.preventDefault();
        const ip = form.ip.trim();
        if (!ip) return show("error", "Type the IP address to block.");
        const ok = await blockIp(ip, form.reason.trim());
        if (ok) setForm({ ip: "", reason: "" });
    };

    const blockedByIp = useMemo(
        () => new Map(data.blocked.map((row) => [row.ip, row])),
        [data.blocked]
    );

    const seen = useMemo(() => {
        const q = filter.trim().toLowerCase();
        return data.seen.filter((item) => {
            if (onlySuspicious && item.failedLogins < 3) return false;
            if (!q) return true;
            return (
                item.ip.includes(q) ||
                (item.location || "").toLowerCase().includes(q) ||
                item.users.some((u) => `${u.name || ""} ${u.email || ""}`.toLowerCase().includes(q))
            );
        });
    }, [data.seen, filter, onlySuspicious]);

    const totalHits = data.blocked.reduce((sum, row) => sum + (row.hits || 0), 0);
    const suspiciousCount = data.seen.filter((item) => item.failedLogins >= 3 && !item.blocked).length;

    return (
        <div className="blocked-ips">

            <div className="bip-header">
                <div>
                    <h1>Blocked IPs</h1>
                    <p>Stop suspicious addresses from using KAD Marketplace. A blocked address cannot sign in, browse products or use the app.</p>
                </div>
                {data.myIp && (
                    <div className="bip-myip" title="This is the address you are using now. It can never be blocked from here.">
                        <span>Your IP</span>
                        <strong>{data.myIp}</strong>
                    </div>
                )}
            </div>

            {notice && <div className={`bip-notice ${notice.type}`}>{notice.text}</div>}

            <div className="bip-stats">
                <div className="bip-stat"><strong>{data.blocked.length}</strong><span>Blocked addresses</span></div>
                <div className="bip-stat"><strong>{totalHits}</strong><span>Blocked attempts</span></div>
                <div className="bip-stat"><strong>{data.seen.length}</strong><span>Addresses seen ({data.days} days)</span></div>
                <div className={`bip-stat ${suspiciousCount ? "warn" : ""}`}><strong>{suspiciousCount}</strong><span>With 3+ failed logins</span></div>
            </div>

            <div className="bip-grid">
                <form className="bip-card" onSubmit={submitManual}>
                    <h2>Block an address</h2>
                    <p className="bip-help">Type an IPv4 or IPv6 address, for example 41.66.12.34.</p>
                    <label htmlFor="bip-ip">IP address</label>
                    <input
                        id="bip-ip"
                        value={form.ip}
                        onChange={(e) => setForm({ ...form, ip: e.target.value })}
                        placeholder="41.66.12.34"
                        autoComplete="off"
                    />
                    <label htmlFor="bip-reason">Reason (optional)</label>
                    <input
                        id="bip-reason"
                        value={form.reason}
                        onChange={(e) => setForm({ ...form, reason: e.target.value })}
                        placeholder="e.g. fake listings, spam, many failed logins"
                        maxLength={255}
                    />
                    <button className="bip-primary" type="submit" disabled={Boolean(busy)}>
                        Block address
                    </button>
                </form>

                <div className="bip-card">
                    <h2>Blocked addresses</h2>
                    {loading ? (
                        <p className="bip-help">Loading...</p>
                    ) : data.blocked.length === 0 ? (
                        <p className="bip-empty">No addresses are blocked.</p>
                    ) : (
                        <ul className="bip-blocked-list">
                            {data.blocked.map((row) => (
                                <li key={row.id}>
                                    <div className="bip-blocked-main">
                                        <code>{row.ip}</code>
                                        {row.reason && <span className="bip-reason">{row.reason}</span>}
                                        <small>
                                            Blocked {formatWhen(row.createdAt)}
                                            {row.blockedBy ? ` by ${userLabel(row.blockedBy)}` : ""}
                                            {" · "}{row.hits || 0} blocked attempt{row.hits === 1 ? "" : "s"}
                                        </small>
                                    </div>
                                    <button
                                        type="button"
                                        className="bip-secondary"
                                        disabled={busy === row.ip}
                                        onClick={() => unblock(row)}
                                    >
                                        Unblock
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            <div className="bip-card">
                <div className="bip-seen-head">
                    <div>
                        <h2>Addresses seen recently</h2>
                        <p className="bip-help">From login history and admin audit logs in the last {data.days} days. Most failed logins first.</p>
                    </div>
                    <div className="bip-filters">
                        <input
                            type="search"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                            placeholder="Search IP, user or place"
                        />
                        <label className="bip-check">
                            <input
                                type="checkbox"
                                checked={onlySuspicious}
                                onChange={(e) => setOnlySuspicious(e.target.checked)}
                            />
                            3+ failed logins
                        </label>
                    </div>
                </div>

                {loading ? (
                    <p className="bip-help">Loading...</p>
                ) : seen.length === 0 ? (
                    <p className="bip-empty">No addresses match.</p>
                ) : (
                    <div className="bip-table-wrap">
                        <table className="bip-table" data-no-stack="true">
                            <thead>
                                <tr>
                                    <th>IP address</th>
                                    <th>Users</th>
                                    <th>Logins</th>
                                    <th>Failed</th>
                                    <th>Admin actions</th>
                                    <th>Last seen</th>
                                    <th aria-label="Action"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {seen.map((item) => {
                                    const isMine = item.ip === data.myIp;
                                    const blockedRow = blockedByIp.get(item.ip);
                                    return (
                                        <tr key={item.ip} className={item.failedLogins >= 3 ? "suspicious" : ""}>
                                            <td data-label="IP address">
                                                <code>{item.ip}</code>
                                                {isMine && <span className="bip-tag you">You</span>}
                                                {item.private && <span className="bip-tag">Internal</span>}
                                                {(item.location || item.device) && (
                                                    <small className="bip-sub">
                                                        {[item.location, item.device].filter(Boolean).join(" · ")}
                                                    </small>
                                                )}
                                            </td>
                                            <td data-label="Users">
                                                {item.users.length === 0
                                                    ? "-"
                                                    : item.users.map(userLabel).join(", ")}
                                                {item.userCount > item.users.length && ` +${item.userCount - item.users.length}`}
                                            </td>
                                            <td data-label="Logins">{item.logins}</td>
                                            <td data-label="Failed">
                                                <span className={item.failedLogins >= 3 ? "bip-bad" : ""}>{item.failedLogins}</span>
                                            </td>
                                            <td data-label="Admin actions">{item.adminActions}</td>
                                            <td data-label="Last seen">{formatWhen(item.lastSeen)}</td>
                                            <td data-label="Action" className="bip-action">
                                                {blockedRow ? (
                                                    <button
                                                        type="button"
                                                        className="bip-secondary"
                                                        disabled={busy === item.ip}
                                                        onClick={() => unblock(blockedRow)}
                                                    >
                                                        Unblock
                                                    </button>
                                                ) : isMine || item.private ? (
                                                    <span className="bip-muted">Can't block</span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="bip-danger"
                                                        disabled={busy === item.ip}
                                                        onClick={() => quickBlock(item)}
                                                    >
                                                        Block
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}

export default BlockedIps;
