import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../../config/axios";
import getImageUrl from "../../utils/imageUrl";
import SupportConversation from "../../components/SupportConversation";
import "./TicketSupport.css";

/*
    Admin view of one support ticket: who sent it, the ticket
    details, the full conversation, a reply box, status and delete.
    Customer replies appear automatically every 15 seconds.
*/

const STATUSES = ["Open", "Pending", "Answered", "Closed"];

function TicketSupport() {
    const { id } = useParams();
    const navigate = useNavigate();

    const [ticket, setTicket] = useState(null);
    const [status, setStatus] = useState("Open");
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);

    const loadTicket = useCallback(async (quiet = false) => {
        try {
            const response = await api.get(`/admin/support/${id}`);
            const data = response.data?.ticket || response.data?.data || null;
            setTicket(data);
            if (!quiet && data) setStatus(data.status || "Open");
        } catch (error) {
            console.error("LOAD TICKET ERROR:", error.response?.data || error.message);
            if (!quiet) setTicket(null);
        } finally {
            if (!quiet) setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        loadTicket();
        const timer = setInterval(() => loadTicket(true), 15000);
        return () => clearInterval(timer);
    }, [loadTicket]);

    const sendReply = async (message) => {
        try {
            setSending(true);
            await api.post(`/admin/support/${id}/messages`, { message });
            await loadTicket(true);
            setStatus("Answered");
            return true;
        } catch (error) {
            alert(error.response?.data?.message || "Failed to send reply.");
            return false;
        } finally {
            setSending(false);
        }
    };

    const updateStatus = async () => {
        try {
            await api.put(`/admin/support/${id}/status`, { status });
            await loadTicket(true);
            alert("Status updated successfully.");
        } catch (error) {
            alert(error.response?.data?.message || "Failed to update status.");
        }
    };

    const deleteTicket = async () => {
        if (!window.confirm("Delete this support ticket and its conversation?")) return;

        try {
            await api.delete(`/admin/support/${id}`);
            navigate("/admin/support");
        } catch (error) {
            alert(error.response?.data?.message || "Failed to delete ticket.");
        }
    };

    if (loading) {
        return <h2>Loading support ticket...</h2>;
    }

    if (!ticket) {
        return (
            <div className="ticket-support">
                <h2>Support ticket not found.</h2>
                <button className="back-btn" onClick={() => navigate("/admin/support")}>Back</button>
            </div>
        );
    }

    const avatar = ticket.user?.profileImage && ticket.user.profileImage !== "default.png"
        ? getImageUrl(ticket.user.profileImage)
        : "/default.png";

    const messages = (ticket.messages || []).map((message) => ({
        ...message,
        senderName: message.senderType === "user" ? ticket.user?.name : undefined
    }));

    return (
        <div className="ticket-support">
            <div className="ticket-card">
                <button className="back-btn" onClick={() => navigate("/admin/support")}>← All tickets</button>

                <h1>Support Ticket #{ticket.id}</h1>

                <div className="user-card">
                    <img src={avatar} alt="" onError={(event) => { event.currentTarget.src = "/default.png"; }} />
                    <div>
                        <h2>{ticket.user?.name || "Unknown User"}</h2>
                        <p>{ticket.user?.email || "-"}</p>
                        <p>{ticket.user?.phone || "-"}</p>
                    </div>
                    {ticket.user?.id && (
                        <button className="status-btn" onClick={() => navigate(`/admin/users/${ticket.user.id}`)}>
                            View user
                        </button>
                    )}
                </div>

                <div className="ticket-grid">
                    <div><strong>Subject</strong><p>{ticket.subject}</p></div>
                    <div><strong>Category</strong><p>{ticket.category}</p></div>
                    <div><strong>Priority</strong><p>{ticket.priority}</p></div>
                    <div><strong>Status</strong><p>{ticket.status}</p></div>
                    <div><strong>Created</strong><p>{new Date(ticket.createdAt).toLocaleString()}</p></div>
                    <div><strong>Last activity</strong><p>{new Date(ticket.updatedAt).toLocaleString()}</p></div>
                </div>

                <h2 className="ticket-convo-heading">Conversation</h2>

                <SupportConversation
                    messages={messages}
                    side="admin"
                    closed={ticket.status === "Closed"}
                    onSend={sendReply}
                    sending={sending}
                />

                <div className="status-box">
                    <strong>Ticket status</strong>
                    <select value={status} onChange={(event) => setStatus(event.target.value)}>
                        {STATUSES.map((value) => <option key={value}>{value}</option>)}
                    </select>
                    <button className="status-btn" onClick={updateStatus}>Update Status</button>
                </div>

                <div className="bottom-buttons">
                    <button className="delete-btn" onClick={deleteTicket}>Delete Ticket</button>
                </div>
            </div>
        </div>
    );
}

export default TicketSupport;
