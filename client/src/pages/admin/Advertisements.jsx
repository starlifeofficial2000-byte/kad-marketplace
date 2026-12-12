import { useEffect, useMemo, useState } from "react";
import api from "../../config/axios";
import getImageUrl from "../../utils/imageUrl";
import "./Advertisements.css";

/*
    Advertisement management.
    Uses every admin action the server offers:
      GET    /admin/advertisements             list
      GET    /admin/advertisements/analytics   views, clicks, CTR
      PUT    /admin/advertisements/:id/approve|reject|pause|resume
      DELETE /admin/advertisements/:id
      POST   /advertisements                   create (with image)
      PUT    /advertisements/:id               edit (image optional)
*/

const PLACEMENTS = ["Homepage", "Category", "Search", "Product", "Store"];
const POSITIONS = ["Hero", "Homepage", "Sidebar", "BetweenProducts", "Footer", "Store"];
const STATUSES = ["Pending", "Approved", "Running", "Paused", "Rejected", "Expired"];

const EMPTY_FORM = {
    title: "",
    subtitle: "",
    description: "",
    buttonText: "Shop Now",
    link: "",
    placement: "Homepage",
    position: "Hero",
    priority: 1,
    status: "Running",
    dailyBudget: 0,
    startDate: "",
    endDate: ""
};

const toDateInput = (value) => (value ? String(value).slice(0, 10) : "");
const showDate = (value) => (value ? new Date(value).toLocaleDateString() : "-");

function Advertisements() {
    const [ads, setAds] = useState([]);
    const [analytics, setAnalytics] = useState({});
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState("All");
    const [search, setSearch] = useState("");
    const [busyId, setBusyId] = useState(null);

    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [imageFile, setImageFile] = useState(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState("");

    const load = async () => {
        try {
            setLoading(true);

            const [list, stats] = await Promise.all([
                api.get("/admin/advertisements"),
                api.get("/admin/advertisements/analytics").catch(() => ({ data: [] }))
            ]);

            const rows = list.data?.advertisements || list.data?.ads || list.data || [];
            setAds(Array.isArray(rows) ? rows : []);

            const statRows = Array.isArray(stats.data) ? stats.data : stats.data?.data || [];
            const byId = {};
            statRows.forEach((row) => {
                byId[row.id] = row;
            });
            setAnalytics(byId);
        } catch (error) {
            console.error("LOAD ADVERTISEMENTS ERROR:", error.response?.data || error.message);
            setAds([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
    }, []);

    const counts = useMemo(() => {
        const result = { All: ads.length };
        STATUSES.forEach((status) => {
            result[status] = ads.filter((ad) => ad.status === status).length;
        });
        return result;
    }, [ads]);

    const totals = useMemo(() => {
        const views = ads.reduce((sum, ad) => sum + Number(ad.impressions || 0), 0);
        const clicks = ads.reduce((sum, ad) => sum + Number(ad.clicks || 0), 0);
        return {
            views,
            clicks,
            ctr: views ? ((clicks / views) * 100).toFixed(2) : "0.00"
        };
    }, [ads]);

    const visibleAds = useMemo(() => {
        const text = search.trim().toLowerCase();
        return ads.filter((ad) => {
            if (filter !== "All" && ad.status !== filter) return false;
            if (!text) return true;
            return [ad.title, ad.advertiser?.name, ad.placement, ad.position]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(text));
        });
    }, [ads, filter, search]);

    const runAction = async (ad, action) => {
        const labels = {
            approve: "approve",
            reject: "reject",
            pause: "pause",
            resume: "resume (set running)",
            delete: "delete"
        };

        if (!window.confirm(`Are you sure you want to ${labels[action]} "${ad.title}"?`)) {
            return;
        }

        try {
            setBusyId(ad.id);

            if (action === "delete") {
                await api.delete(`/admin/advertisements/${ad.id}`);
            } else {
                await api.put(`/admin/advertisements/${ad.id}/${action}`);
            }

            await load();
        } catch (error) {
            alert(error.response?.data?.message || "Action failed. Please try again.");
        } finally {
            setBusyId(null);
        }
    };

    const openCreate = () => {
        setEditing(null);
        setForm(EMPTY_FORM);
        setImageFile(null);
        setFormError("");
        setFormOpen(true);
    };

    const openEdit = (ad) => {
        setEditing(ad);
        setForm({
            title: ad.title || "",
            subtitle: ad.subtitle || "",
            description: ad.description || "",
            buttonText: ad.buttonText || "",
            link: ad.link || "",
            placement: ad.placement || "Homepage",
            position: ad.position || "Hero",
            priority: ad.priority ?? 1,
            status: ad.status || "Pending",
            dailyBudget: ad.dailyBudget ?? 0,
            startDate: toDateInput(ad.startDate),
            endDate: toDateInput(ad.endDate)
        });
        setImageFile(null);
        setFormError("");
        setFormOpen(true);
    };

    const updateField = (event) => {
        const { name, value } = event.target;
        setForm((previous) => ({ ...previous, [name]: value }));
    };

    const saveAd = async (event) => {
        event.preventDefault();

        if (!form.title.trim()) {
            setFormError("Title is required.");
            return;
        }

        if (!editing && !imageFile) {
            setFormError("Please choose an image for the advertisement.");
            return;
        }

        try {
            setSaving(true);
            setFormError("");

            const data = new FormData();
            Object.entries(form).forEach(([key, value]) => {
                if (value !== "" && value !== null && value !== undefined) {
                    data.append(key, value);
                }
            });
            if (imageFile) data.append("image", imageFile);

            if (editing) {
                await api.put(`/advertisements/${editing.id}`, data);
            } else {
                await api.post("/advertisements", data);
            }

            setFormOpen(false);
            await load();
        } catch (error) {
            setFormError(error.response?.data?.message || "Unable to save the advertisement.");
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="advertisements-page">
                <h2>Loading advertisements...</h2>
            </div>
        );
    }

    return (
        <div className="advertisements-page">
            <div className="ads-header">
                <div>
                    <h1>Advertisement Management</h1>
                    <p>Approve, reject, pause, resume, edit and create adverts, and see how each one performs.</p>
                </div>
                <button type="button" className="ads-create-btn" onClick={openCreate}>
                    + Create Advertisement
                </button>
            </div>

            <div className="ads-stats">
                <div className="ads-stat"><span>Total adverts</span><strong>{counts.All}</strong></div>
                <div className="ads-stat"><span>Waiting for approval</span><strong>{counts.Pending}</strong></div>
                <div className="ads-stat"><span>Running</span><strong>{counts.Running}</strong></div>
                <div className="ads-stat"><span>Views</span><strong>{totals.views.toLocaleString()}</strong></div>
                <div className="ads-stat"><span>Clicks</span><strong>{totals.clicks.toLocaleString()}</strong></div>
                <div className="ads-stat"><span>Click rate</span><strong>{totals.ctr}%</strong></div>
            </div>

            <div className="ads-toolbar">
                <div className="ads-filters">
                    {["All", ...STATUSES].map((status) => (
                        <button
                            key={status}
                            type="button"
                            className={filter === status ? "ads-filter active" : "ads-filter"}
                            onClick={() => setFilter(status)}
                        >
                            {status} <span>{counts[status] || 0}</span>
                        </button>
                    ))}
                </div>
                <input
                    type="search"
                    className="ads-search"
                    placeholder="Search title, advertiser or placement..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                />
            </div>

            <div className="ads-table-wrap">
                <table className="ads-table">
                    <thead>
                        <tr>
                            <th>Image</th>
                            <th>Title</th>
                            <th>Advertiser</th>
                            <th>Where</th>
                            <th>Status</th>
                            <th>Views</th>
                            <th>Clicks</th>
                            <th>Click rate</th>
                            <th>Runs</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {visibleAds.length === 0 ? (
                            <tr>
                                <td colSpan="10" className="ads-empty">No advertisements found.</td>
                            </tr>
                        ) : (
                            visibleAds.map((ad) => {
                                const stats = analytics[ad.id] || {};
                                const busy = busyId === ad.id;
                                const image = ad.image ? getImageUrl(ad.image) : "";

                                return (
                                    <tr key={ad.id}>
                                        <td>
                                            {image ? (
                                                <img className="ads-thumb" src={image} alt={ad.title} />
                                            ) : (
                                                "-"
                                            )}
                                        </td>
                                        <td>
                                            <strong>{ad.title}</strong>
                                            {ad.subtitle && <div className="ads-sub">{ad.subtitle}</div>}
                                        </td>
                                        <td>{ad.advertiser?.name || ad.user?.name || "Admin"}</td>
                                        <td>{ad.placement} / {ad.position}</td>
                                        <td>
                                            <span className={`ads-status ads-status-${String(ad.status).toLowerCase()}`}>
                                                {ad.status}
                                            </span>
                                        </td>
                                        <td>{Number(ad.impressions || 0).toLocaleString()}</td>
                                        <td>{Number(ad.clicks || 0).toLocaleString()}</td>
                                        <td>{stats.ctr ?? "0.00"}%</td>
                                        <td>{ad.startDate || ad.endDate ? `${showDate(ad.startDate)} to ${showDate(ad.endDate)}` : "No end date"}</td>
                                        <td>
                                            <div className="ads-actions">
                                                {["Pending", "Rejected", "Expired"].includes(ad.status) && (
                                                    <button type="button" className="approve-btn" disabled={busy} onClick={() => runAction(ad, "approve")}>
                                                        Approve
                                                    </button>
                                                )}
                                                {!["Rejected"].includes(ad.status) && (
                                                    <button type="button" className="reject-btn" disabled={busy} onClick={() => runAction(ad, "reject")}>
                                                        Reject
                                                    </button>
                                                )}
                                                {["Approved", "Running"].includes(ad.status) && (
                                                    <button type="button" className="pause-btn" disabled={busy} onClick={() => runAction(ad, "pause")}>
                                                        Pause
                                                    </button>
                                                )}
                                                {["Approved", "Paused"].includes(ad.status) && (
                                                    <button type="button" className="resume-btn" disabled={busy} onClick={() => runAction(ad, "resume")}>
                                                        {ad.status === "Approved" ? "Start Running" : "Resume"}
                                                    </button>
                                                )}
                                                <button type="button" className="edit-btn" disabled={busy} onClick={() => openEdit(ad)}>
                                                    Edit
                                                </button>
                                                <button type="button" className="delete-btn" disabled={busy} onClick={() => runAction(ad, "delete")}>
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            <p className="ads-note">
                Only <strong>Running</strong> adverts are shown to visitors. Approving an advert marks it ready; press
                &nbsp;<strong>Start Running</strong> to put it live.
            </p>

            {formOpen && (
                <div className="ads-modal-overlay" onClick={() => !saving && setFormOpen(false)}>
                    <form className="ads-modal" onClick={(event) => event.stopPropagation()} onSubmit={saveAd}>
                        <h2>{editing ? `Edit "${editing.title}"` : "Create Advertisement"}</h2>

                        {formError && <div className="ads-form-error">{formError}</div>}

                        <div className="ads-form-grid">
                            <label>Title *<input name="title" value={form.title} onChange={updateField} /></label>
                            <label>Subtitle<input name="subtitle" value={form.subtitle} onChange={updateField} /></label>
                            <label className="ads-wide">Description<textarea name="description" rows="3" value={form.description} onChange={updateField} /></label>
                            <label>Button text<input name="buttonText" value={form.buttonText} onChange={updateField} /></label>
                            <label>Link (where the button goes)<input name="link" value={form.link} onChange={updateField} placeholder="https://..." /></label>
                            <label>Placement
                                <select name="placement" value={form.placement} onChange={updateField}>
                                    {PLACEMENTS.map((value) => <option key={value}>{value}</option>)}
                                </select>
                            </label>
                            <label>Position
                                <select name="position" value={form.position} onChange={updateField}>
                                    {POSITIONS.map((value) => <option key={value}>{value}</option>)}
                                </select>
                            </label>
                            <label>Status
                                <select name="status" value={form.status} onChange={updateField}>
                                    {STATUSES.map((value) => <option key={value}>{value}</option>)}
                                </select>
                            </label>
                            <label>Priority (higher shows first)<input type="number" min="1" name="priority" value={form.priority} onChange={updateField} /></label>
                            <label>Daily budget (GH₵)<input type="number" min="0" step="0.01" name="dailyBudget" value={form.dailyBudget} onChange={updateField} /></label>
                            <label>Start date<input type="date" name="startDate" value={form.startDate} onChange={updateField} /></label>
                            <label>End date<input type="date" name="endDate" value={form.endDate} onChange={updateField} /></label>
                            <label className="ads-wide">
                                Image {editing ? "(leave empty to keep the current one)" : "*"}
                                <input type="file" accept="image/*" onChange={(event) => setImageFile(event.target.files?.[0] || null)} />
                            </label>
                        </div>

                        <div className="ads-modal-actions">
                            <button type="button" className="ads-cancel-btn" disabled={saving} onClick={() => setFormOpen(false)}>
                                Cancel
                            </button>
                            <button type="submit" className="ads-create-btn" disabled={saving}>
                                {saving ? "Saving..." : editing ? "Save Changes" : "Create Advertisement"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}

export default Advertisements;
