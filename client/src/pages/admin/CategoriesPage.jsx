import { useEffect, useMemo, useState } from "react";
import api from "../../config/axios";
import "./AdminModeration.css";

const EMPTY_FORM = { id: null, name: "", parentId: "", icon: "", status: true, featured: false, homepage: true };

function CategoriesPage() {

    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const [expanded, setExpanded] = useState({});
    const [form, setForm] = useState(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const loadCategories = async () => {
        try {
            setLoading(true);
            const response = await api.get("/admin/categories");
            setCategories(Array.isArray(response.data) ? response.data : response.data?.categories || []);
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to load categories." });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { loadCategories(); }, []);

    const byOrder = (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || a.id - b.id;

    const tree = useMemo(() => {
        const parents = categories.filter((category) => !category.parentId).sort(byOrder);
        const term = search.trim().toLowerCase();
        return parents
            .map((parent) => ({
                ...parent,
                children: categories.filter((category) => category.parentId === parent.id).sort(byOrder)
            }))
            .filter((parent) => !term ||
                parent.name.toLowerCase().includes(term) ||
                parent.children.some((child) => child.name.toLowerCase().includes(term)));
    }, [categories, search]);

    const parents = useMemo(() => categories.filter((category) => !category.parentId).sort(byOrder), [categories]);

    const save = async (event) => {
        event.preventDefault();
        if (!form.name.trim()) return;
        try {
            setBusy(true);
            const payload = {
                name: form.name.trim(),
                parentId: form.parentId || null,
                icon: form.icon,
                status: form.status,
                featured: form.featured,
                homepage: form.homepage
            };
            if (form.id) {
                await api.put(`/admin/categories/${form.id}`, payload);
            } else {
                await api.post("/admin/categories", payload);
            }
            setNotice({ type: "success", text: form.id ? "Category updated." : "Category added." });
            if (form.parentId) setExpanded((state) => ({ ...state, [form.parentId]: true }));
            setForm(null);
            loadCategories();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to save category." });
        } finally {
            setBusy(false);
        }
    };

    const update = async (category, changes, message) => {
        try {
            await api.put(`/admin/categories/${category.id}`, changes);
            if (message) setNotice({ type: "success", text: message });
            loadCategories();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to update category." });
        }
    };

    /* Swap display order with the neighbour above or below. */
    const move = async (list, index, direction) => {
        const target = index + direction;
        if (target < 0 || target >= list.length) return;
        const a = list[index];
        const b = list[target];
        try {
            // Give every sibling a clean sequential order first, then swap.
            const orders = list.map((_, position) => position + 1);
            [orders[index], orders[target]] = [orders[target], orders[index]];
            await Promise.all(list.map((item, position) =>
                item.displayOrder === orders[position]
                    ? null
                    : api.put(`/admin/categories/${item.id}`, { displayOrder: orders[position] })
            ));
            setNotice({ type: "success", text: `Moved "${a.name}" ${direction < 0 ? "above" : "below"} "${b.name}".` });
            loadCategories();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to reorder." });
        }
    };

    const remove = async (category) => {
        if (!window.confirm(`Delete "${category.name}"? This cannot be undone.`)) return;
        try {
            await api.delete(`/admin/categories/${category.id}`);
            setNotice({ type: "success", text: "Category deleted." });
            loadCategories();
        } catch (error) {
            setNotice({ type: "error", text: error.response?.data?.message || "Unable to delete category." });
        }
    };

    const row = (category, list, index, isChild) => (
        <tr key={category.id} className={isChild ? "child" : "parent"}>
            <td>
                {!isChild && (
                    <button className="km-btn ghost small" style={{ marginRight: 8 }} onClick={() => setExpanded((state) => ({ ...state, [category.id]: !state[category.id] }))}>
                        {expanded[category.id] || search ? "▾" : "▸"}
                    </button>
                )}
                {category.icon && category.icon.length <= 4 ? `${category.icon} ` : ""}
                {category.name}
                {!isChild && <span className="km-muted"> · {category.children.length} sub</span>}
            </td>
            <td>{category.productCount ?? 0}</td>
            <td>
                <span className={`km-badge ${category.status === false ? "hidden" : "active"}`}>
                    {category.status === false ? "Hidden" : "Visible"}
                </span>
                {!isChild && category.featured && <span className="km-badge info" style={{ marginLeft: 6 }}>Featured</span>}
            </td>
            <td>
                <div className="km-actions" style={{ marginTop: 0 }}>
                    <button className="km-btn ghost small" title="Move up" disabled={index === 0} onClick={() => move(list, index, -1)}>↑</button>
                    <button className="km-btn ghost small" title="Move down" disabled={index === list.length - 1} onClick={() => move(list, index, 1)}>↓</button>
                    <button className="km-btn small" onClick={() => setForm({
                        id: category.id,
                        name: category.name,
                        parentId: category.parentId || "",
                        icon: category.icon || "",
                        status: category.status !== false,
                        featured: Boolean(category.featured),
                        homepage: category.homepage !== false
                    })}>Edit</button>
                    <button className="km-btn small" onClick={() => update(category, { status: category.status === false }, category.status === false ? "Category is visible again." : "Category hidden from sellers and buyers.")}>
                        {category.status === false ? "Show" : "Hide"}
                    </button>
                    {!isChild && (
                        <button className="km-btn small" onClick={() => setForm({ ...EMPTY_FORM, parentId: category.id })}>+ Sub</button>
                    )}
                    <button className="km-btn danger small" onClick={() => remove(category)}>Delete</button>
                </div>
            </td>
        </tr>
    );

    return (
        <div className="km-page">

            <div className="km-header">
                <div>
                    <h1>🗂️ Categories</h1>
                    <p className="km-subtitle">Categories sellers choose from when listing, on the website and the app. Hide a category to stop new listings without breaking old ones.</p>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input className="km-input" placeholder="Search categories…" value={search} onChange={(event) => setSearch(event.target.value)} />
                    <button className="km-btn primary" onClick={() => setForm({ ...EMPTY_FORM })}>+ Add category</button>
                </div>
            </div>

            {notice && <div className={`km-alert ${notice.type}`}>{notice.text}</div>}

            {loading ? (
                <div className="km-empty">Loading categories…</div>
            ) : tree.length === 0 ? (
                <div className="km-empty">No categories yet.</div>
            ) : (
                <div className="km-table-wrap">
                    <table className="km-table">
                        <thead>
                            <tr>
                                <th>Name</th>
                                <th>Live listings</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {tree.map((parent, index) => [
                                row(parent, tree, index, false),
                                ...((expanded[parent.id] || search)
                                    ? parent.children.map((child, childIndex) => row(child, parent.children, childIndex, true))
                                    : [])
                            ])}
                        </tbody>
                    </table>
                </div>
            )}

            {form && (
                <div className="km-modal-backdrop" onClick={() => !busy && setForm(null)}>
                    <div className="km-modal" onClick={(event) => event.stopPropagation()}>
                        <h2>{form.id ? "Edit category" : form.parentId ? "Add subcategory" : "Add category"}</h2>
                        <form className="km-form" onSubmit={save}>
                            <label>
                                Name
                                <input className="km-input" autoFocus required maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
                            </label>
                            <label>
                                Parent category
                                <select className="km-select" value={form.parentId} onChange={(event) => setForm({ ...form, parentId: event.target.value ? Number(event.target.value) : "" })}>
                                    <option value="">None (top-level category)</option>
                                    {parents.filter((parent) => parent.id !== form.id).map((parent) => (
                                        <option key={parent.id} value={parent.id}>{parent.name}</option>
                                    ))}
                                </select>
                            </label>
                            {!form.parentId && (
                                <label>
                                    Icon (an emoji, optional)
                                    <input className="km-input" maxLength={4} value={form.icon} onChange={(event) => setForm({ ...form, icon: event.target.value })} placeholder="📱" />
                                </label>
                            )}
                            <label className="inline">
                                <input type="checkbox" checked={form.status} onChange={(event) => setForm({ ...form, status: event.target.checked })} />
                                Visible to sellers and buyers
                            </label>
                            {!form.parentId && (
                                <>
                                    <label className="inline">
                                        <input type="checkbox" checked={form.featured} onChange={(event) => setForm({ ...form, featured: event.target.checked })} />
                                        Featured
                                    </label>
                                    <label className="inline">
                                        <input type="checkbox" checked={form.homepage} onChange={(event) => setForm({ ...form, homepage: event.target.checked })} />
                                        Show on homepage
                                    </label>
                                </>
                            )}
                            {form.id && <p className="km-muted">Renaming also updates existing listings in this category.</p>}
                            <div className="km-actions">
                                <button className="km-btn primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
                                <button className="km-btn ghost" type="button" disabled={busy} onClick={() => setForm(null)}>Cancel</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default CategoriesPage;
