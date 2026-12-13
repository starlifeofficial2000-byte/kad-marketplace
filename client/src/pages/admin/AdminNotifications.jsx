import { useEffect, useMemo, useState } from "react";
import api from "../../config/axios";

import "./AdminNotifications.css";


const defaultForm = {
    title: "",
    message: "",
    recipient: "Everyone",
    userId: "",
    sendInApp: true,
    sendEmail: false
};

const PICK_LIMIT = 200;


function AdminNotifications() {

    const [users, setUsers] = useState([]);
    const [loadingUsers, setLoadingUsers] = useState(false);
    const [sending, setSending] = useState(false);
    const [form, setForm] = useState(defaultForm);
    const [selectedIds, setSelectedIds] = useState([]);
    const [search, setSearch] = useState("");
    const [result, setResult] = useState(null);


    /* =========================================
       LOAD USERS
    ========================================= */

    useEffect(() => {
        loadUsers();
    }, []);


    const loadUsers = async () => {
        try {
            setLoadingUsers(true);
            const response = await api.get("/admin/notifications/users");
            const usersData =
                response.data?.users ||
                response.data?.data ||
                response.data;
            setUsers(Array.isArray(usersData) ? usersData : []);
        }
        catch (error) {
            console.error("LOAD USERS ERROR:", error.response?.data || error.message);
            setUsers([]);
        }
        finally {
            setLoadingUsers(false);
        }
    };


    const isSingle = form.recipient === "Specific User";
    const isSelected = form.recipient === "Selected Users";
    const picking = isSingle || isSelected;


    const filteredUsers = useMemo(() => {
        const term = search.trim().toLowerCase();
        if (!term) return users;
        return users.filter((user) =>
            [user.name, user.email, user.phone]
                .some((value) => String(value || "").toLowerCase().includes(term))
        );
    }, [users, search]);

    const usersById = useMemo(() => {
        const map = new Map();
        users.forEach((user) => map.set(String(user.id), user));
        return map;
    }, [users]);


    /* =========================================
       HANDLERS
    ========================================= */

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm((previous) => ({
            ...previous,
            [name]: type === "checkbox" ? checked : value
        }));
    };

    const toggleUser = (id) => {
        const key = String(id);
        setSelectedIds((previous) =>
            previous.includes(key)
                ? previous.filter((item) => item !== key)
                : [...previous, key]
        );
    };

    const selectAllShown = () => {
        setSelectedIds((previous) => {
            const next = new Set(previous);
            filteredUsers.forEach((user) => next.add(String(user.id)));
            return [...next];
        });
    };

    const clearSelection = () => setSelectedIds([]);


    /* =========================================
       SEND
    ========================================= */

    const sendNotification = async () => {

        setResult(null);

        if (!form.title.trim()) {
            alert(form.sendEmail && !form.sendInApp ? "Email subject is required." : "Notification title is required.");
            return;
        }

        if (!form.message.trim()) {
            alert("Message is required.");
            return;
        }

        if (!form.sendInApp && !form.sendEmail) {
            alert("Choose at least one: In-app notification or Email.");
            return;
        }

        if (isSingle && !form.userId) {
            alert("Please select a user.");
            return;
        }

        if (isSelected && !selectedIds.length) {
            alert("Please tick at least one user.");
            return;
        }

        const audience =
            isSingle
                ? "1 person"
                : isSelected
                    ? `${selectedIds.length} selected user(s)`
                    : form.recipient === "Everyone"
                        ? "ALL users"
                        : `all ${form.recipient.toLowerCase()}`;

        const channels = [
            form.sendInApp ? "in-app notification" : null,
            form.sendEmail ? "email" : null
        ].filter(Boolean).join(" and ");

        if (!window.confirm(`Send this ${channels} to ${audience}?`)) return;

        try {
            setSending(true);

            const payload = {
                title: form.title,
                message: form.message,
                recipient: form.recipient,
                sendInApp: form.sendInApp,
                sendEmail: form.sendEmail
            };
            if (isSingle) payload.userId = form.userId;
            if (isSelected) payload.userIds = selectedIds.map(Number);

            const response = await api.post(
                "/admin/notifications/send",
                payload,
                { timeout: 120000 }
            );

            setResult({ ok: true, text: response.data?.message || "Sent." });
            setForm((previous) => ({ ...previous, title: "", message: "" }));
        }
        catch (error) {
            console.error("SEND NOTIFICATION ERROR:", error.response?.data || error.message);
            setResult({
                ok: false,
                text: error.response?.data?.message || "Unable to send. Please try again."
            });
        }
        finally {
            setSending(false);
        }
    };


    const shownUsers = filteredUsers.slice(0, PICK_LIMIT);

    const buttonLabel =
        sending
            ? "Sending..."
            : form.sendInApp && form.sendEmail
                ? "Send Notification + Email"
                : form.sendEmail
                    ? "Send Email"
                    : "Send Notification";


    return (

        <div className="admin-notifications">

            <h1>Send Notification</h1>

            <div className="notification-form">

                {/* HOW TO SEND */}
                <div className="an-section-label">Send as</div>

                <div className="an-channels">
                    <label className={`an-channel ${form.sendInApp ? "is-on" : ""}`}>
                        <input
                            type="checkbox"
                            name="sendInApp"
                            checked={form.sendInApp}
                            onChange={handleChange}
                        />
                        <span>
                            <strong>In-app notification</strong>
                            <small>Bell on the website and phone push</small>
                        </span>
                    </label>

                    <label className={`an-channel ${form.sendEmail ? "is-on" : ""}`}>
                        <input
                            type="checkbox"
                            name="sendEmail"
                            checked={form.sendEmail}
                            onChange={handleChange}
                        />
                        <span>
                            <strong>Email</strong>
                            <small>Sent to each user's email address</small>
                        </span>
                    </label>
                </div>


                {/* TITLE */}
                <input
                    type="text"
                    name="title"
                    placeholder={form.sendEmail ? "Title (also the email subject)" : "Notification Title"}
                    value={form.title}
                    onChange={handleChange}
                    maxLength={160}
                />

                {/* MESSAGE */}
                <textarea
                    name="message"
                    placeholder="Message"
                    value={form.message}
                    onChange={handleChange}
                    rows="6"
                    maxLength={5000}
                />


                {/* RECIPIENT */}
                <div className="an-section-label">Send to</div>

                <select
                    name="recipient"
                    value={form.recipient}
                    onChange={handleChange}
                >
                    <option value="Everyone">All users</option>
                    <option value="Buyers">Buyers</option>
                    <option value="Sellers">Sellers</option>
                    <option value="Administrators">Administrators</option>
                    <option value="Selected Users">Selected users</option>
                    <option value="Specific User">One person</option>
                </select>


                {/* USER PICKER */}
                {picking && (
                    <div className="an-picker">

                        <input
                            type="search"
                            placeholder="Search by name, email or phone"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                        />

                        {isSelected && (
                            <div className="an-picker-bar">
                                <span>{selectedIds.length} selected</span>
                                <div>
                                    <button type="button" className="an-link-btn" onClick={selectAllShown}>
                                        Select all {search.trim() ? "found" : ""} ({filteredUsers.length})
                                    </button>
                                    <button type="button" className="an-link-btn" onClick={clearSelection} disabled={!selectedIds.length}>
                                        Clear
                                    </button>
                                </div>
                            </div>
                        )}

                        {isSelected && selectedIds.length > 0 && (
                            <div className="an-chips">
                                {selectedIds.slice(0, 30).map((id) => (
                                    <button
                                        type="button"
                                        key={id}
                                        className="an-chip"
                                        onClick={() => toggleUser(id)}
                                        title="Remove"
                                    >
                                        {usersById.get(id)?.name || `User ${id}`} ×
                                    </button>
                                ))}
                                {selectedIds.length > 30 && (
                                    <span className="an-chip-more">+{selectedIds.length - 30} more</span>
                                )}
                            </div>
                        )}

                        <div className="an-user-list">
                            {loadingUsers && <p className="an-empty">Loading users...</p>}

                            {!loadingUsers && !shownUsers.length && (
                                <p className="an-empty">No users found.</p>
                            )}

                            {!loadingUsers && shownUsers.map((user) => {
                                const key = String(user.id);
                                const checked = isSingle
                                    ? String(form.userId) === key
                                    : selectedIds.includes(key);
                                return (
                                    <label key={user.id} className={`an-user ${checked ? "is-on" : ""}`}>
                                        <input
                                            type={isSingle ? "radio" : "checkbox"}
                                            name={isSingle ? "an-single-user" : undefined}
                                            checked={checked}
                                            onChange={() =>
                                                isSingle
                                                    ? setForm((previous) => ({ ...previous, userId: key }))
                                                    : toggleUser(key)
                                            }
                                        />
                                        <span className="an-user-text">
                                            <strong>{user.name || "No name"}</strong>
                                            <small>
                                                {user.email || "No email"}
                                                {user.isSeller ? " · Seller" : ""}
                                                {user.role === "admin" ? " · Admin" : ""}
                                                {user.status === "blocked" ? " · Blocked" : ""}
                                            </small>
                                        </span>
                                    </label>
                                );
                            })}

                            {!loadingUsers && filteredUsers.length > PICK_LIMIT && (
                                <p className="an-empty">
                                    Showing {PICK_LIMIT} of {filteredUsers.length}. Search to find others.
                                </p>
                            )}
                        </div>
                    </div>
                )}


                {form.sendEmail && (
                    <p className="an-hint">
                        Group emails skip users who turned off email notifications. People you pick by hand always get it.
                    </p>
                )}


                {result && (
                    <div className={`an-result ${result.ok ? "is-ok" : "is-error"}`}>
                        {result.text}
                    </div>
                )}


                {/* SEND BUTTON */}
                <button
                    type="button"
                    className="an-send-btn"
                    onClick={sendNotification}
                    disabled={sending}
                >
                    {buttonLabel}
                </button>

            </div>

        </div>

    );

}


export default AdminNotifications;
