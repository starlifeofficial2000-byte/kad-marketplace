import { useCallback, useEffect, useState } from "react";
import api from "../../config/axios";
import "./PlansAndPrices.css";

/* =========================================================
   PLANS & PRICES
   1. Give a user a subscription plan without payment
   2. Edit the promotion prices for Featured, Trending and
      Recommended (Feature, Boost, Express)
========================================================= */

const PRICE_ROWS = [
    { key: "Feature", label: "Featured", help: "Feature promotion, shows in Featured on the homepage (7 days)" },
    { key: "Boost", label: "Trending", help: "Boost promotion, shows in Trending on the homepage (3 days)" },
    { key: "Express", label: "Recommended", help: "Express promotion, shows in Recommended on the homepage (7 days)" }
];

const formatDate = (value) =>
    value ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "-";

function PlansAndPrices() {

    const [plans, setPlans] = useState([]);
    const [subscriptions, setSubscriptions] = useState([]);
    const [prices, setPrices] = useState({ Feature: "", Boost: "", Express: "" });
    const [loading, setLoading] = useState(true);

    const [query, setQuery] = useState("");
    const [results, setResults] = useState([]);
    const [selectedUser, setSelectedUser] = useState(null);
    const [planId, setPlanId] = useState("");
    const [days, setDays] = useState("");
    const [giving, setGiving] = useState(false);
    const [savingPrices, setSavingPrices] = useState(false);
    const [notice, setNotice] = useState(null);

    const show = (type, text) => {
        setNotice({ type, text });
        window.clearTimeout(show.timer);
        show.timer = window.setTimeout(() => setNotice(null), 6000);
    };

    const load = useCallback(async () => {
        try {
            const { data } = await api.get("/admin/plan-grants");
            setPlans(data.plans || []);
            setSubscriptions(data.subscriptions || []);
            if (data.prices) setPrices({ ...data.prices });
        } catch (error) {
            show("error", error.response?.data?.message || "Could not load plans.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    /* search users as the admin types */
    useEffect(() => {
        const q = query.trim();
        if (q.length < 2 || (selectedUser && q === (selectedUser.name || selectedUser.email))) {
            setResults([]);
            return undefined;
        }
        const timer = setTimeout(async () => {
            try {
                const { data } = await api.get("/admin/plan-grants/users", { params: { q } });
                setResults(data.users || []);
            } catch {
                setResults([]);
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [query, selectedUser]);

    const selectedPlan = plans.find((p) => String(p.id) === String(planId));

    const pickUser = (user) => {
        setSelectedUser(user);
        setQuery(user.name || user.email);
        setResults([]);
    };

    const givePlan = async (event) => {
        event.preventDefault();
        if (!selectedUser) return show("error", "Search and pick a user first.");
        if (!planId) return show("error", "Choose a plan.");
        setGiving(true);
        try {
            const { data } = await api.post("/admin/plan-grants", {
                userId: selectedUser.id,
                planId: Number(planId),
                days: days ? Number(days) : undefined
            });
            show("success", data.message || "Plan given.");
            setSelectedUser(null);
            setQuery("");
            setPlanId("");
            setDays("");
            load();
        } catch (error) {
            show("error", error.response?.data?.message || "Could not give the plan.");
        } finally {
            setGiving(false);
        }
    };

    const endPlan = async (subscription) => {
        const name = subscription.user?.name || subscription.user?.email || "this user";
        if (!window.confirm(`End the ${subscription.subscriptionPlan?.name || ""} plan for ${name} now?`)) return;
        try {
            await api.put(`/admin/plan-grants/${subscription.id}/end`);
            show("success", "Plan ended.");
            load();
        } catch (error) {
            show("error", error.response?.data?.message || "Could not end the plan.");
        }
    };

    const savePrices = async (event) => {
        event.preventDefault();
        setSavingPrices(true);
        try {
            const { data } = await api.put("/admin/promotion-prices", prices);
            setPrices({ ...data.prices });
            show("success", "Promotion prices saved. New promotions use them right away.");
        } catch (error) {
            show("error", error.response?.data?.message || "Could not save prices.");
        } finally {
            setSavingPrices(false);
        }
    };

    if (loading) return <div className="plans-prices"><p>Loading...</p></div>;

    return (
        <div className="plans-prices">

            <div className="pp-header">
                <h1>Plans &amp; Prices</h1>
                <p>Give a seller a plan for free, and set what promotions cost.</p>
            </div>

            {notice && <div className={`pp-notice ${notice.type}`}>{notice.text}</div>}

            <div className="pp-grid">

                {/* ============ GIVE A PLAN ============ */}
                <form className="pp-card" onSubmit={givePlan}>
                    <h2>Give A Plan Without Payment</h2>
                    <p className="pp-help">
                        The user gets the plan straight away, with full credits, as if they had paid.
                        It replaces their current plan.
                    </p>

                    <label htmlFor="pp-user">User</label>
                    <div className="pp-search">
                        <input
                            id="pp-user"
                            type="text"
                            placeholder="Search by name, email or phone"
                            value={query}
                            onChange={(e) => { setQuery(e.target.value); setSelectedUser(null); }}
                            autoComplete="off"
                        />
                        {results.length > 0 && (
                            <ul className="pp-results">
                                {results.map((user) => (
                                    <li key={user.id}>
                                        <button type="button" onClick={() => pickUser(user)}>
                                            <strong>{user.name || "No name"}</strong>
                                            <span>{user.email}{user.phone ? ` · ${user.phone}` : ""}</span>
                                            <small>
                                                {user.subscription?.status === "active"
                                                    ? `Current plan: ${user.subscription.planName || "plan"} until ${formatDate(user.subscription.endDate)}`
                                                    : "No active plan"}
                                            </small>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    {selectedUser && (
                        <div className="pp-selected">
                            Selected: <strong>{selectedUser.name || selectedUser.email}</strong> ({selectedUser.email})
                        </div>
                    )}

                    <label htmlFor="pp-plan">Plan</label>
                    <select id="pp-plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
                        <option value="">Choose a plan</option>
                        {plans.map((plan) => (
                            <option key={plan.id} value={plan.id}>
                                {plan.name} (normally GH₵{Number(plan.price || 0)} for {plan.duration || 30} days){plan.isActive === false ? " - hidden" : ""}
                            </option>
                        ))}
                    </select>

                    <label htmlFor="pp-days">Days</label>
                    <input
                        id="pp-days"
                        type="number"
                        min="1"
                        max="3650"
                        placeholder={selectedPlan ? `${selectedPlan.duration || 30} (plan default)` : "Plan default"}
                        value={days}
                        onChange={(e) => setDays(e.target.value)}
                    />

                    {selectedPlan && (
                        <p className="pp-help">
                            Includes {selectedPlan.maxProducts ?? "-"} products, {selectedPlan.boostCredits ?? 0} boost,{" "}
                            {selectedPlan.featuredCredits ?? 0} featured and {selectedPlan.expressCredits ?? 0} express credits.
                        </p>
                    )}

                    <button type="submit" className="pp-primary" disabled={giving}>
                        {giving ? "Giving plan..." : "Give Plan"}
                    </button>
                </form>

                {/* ============ PROMOTION PRICES ============ */}
                <form className="pp-card" onSubmit={savePrices}>
                    <h2>Promotion Prices</h2>
                    <p className="pp-help">
                        What a seller pays (GH₵) to promote one product when they have no plan credits left.
                    </p>

                    {PRICE_ROWS.map((row) => (
                        <div className="pp-price-row" key={row.key}>
                            <div>
                                <label htmlFor={`pp-price-${row.key}`}>{row.label}</label>
                                <small>{row.help}</small>
                            </div>
                            <div className="pp-money">
                                <span>GH₵</span>
                                <input
                                    id={`pp-price-${row.key}`}
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={prices[row.key]}
                                    onChange={(e) => setPrices({ ...prices, [row.key]: e.target.value })}
                                />
                            </div>
                        </div>
                    ))}

                    <button type="submit" className="pp-primary" disabled={savingPrices}>
                        {savingPrices ? "Saving..." : "Save Prices"}
                    </button>
                </form>

            </div>

            {/* ============ ACTIVE PLANS ============ */}
            <div className="pp-card">
                <h2>Active Plans ({subscriptions.length})</h2>
                {subscriptions.length === 0 ? (
                    <p className="pp-help">No active plans yet.</p>
                ) : (
                    <div className="pp-table-wrap">
                        <table className="pp-table">
                            <thead>
                                <tr>
                                    <th>User</th>
                                    <th>Plan</th>
                                    <th>Started</th>
                                    <th>Ends</th>
                                    <th>Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {subscriptions.map((s) => (
                                    <tr key={s.id}>
                                        <td>
                                            <strong>{s.user?.name || "Unknown"}</strong>
                                            <br />
                                            <small>{s.user?.email}</small>
                                        </td>
                                        <td>{s.subscriptionPlan?.name || "-"}</td>
                                        <td>{formatDate(s.startDate)}</td>
                                        <td>{formatDate(s.endDate)}</td>
                                        <td>
                                            <button type="button" className="pp-danger" onClick={() => endPlan(s)}>
                                                End Plan
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

        </div>
    );
}

export default PlansAndPrices;
