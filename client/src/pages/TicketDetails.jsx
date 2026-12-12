import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import api from "../config/axios";
import SupportConversation from "../components/SupportConversation";
import "./TicketDetails.css";

/*
    A user's support ticket: details plus the full conversation
    with KAD Support. The user can reply until the ticket is closed.
    New replies from support appear automatically.
*/

function TicketDetails() {
    const { id } = useParams();
    const [ticket, setTicket] = useState(null);
    const [messages, setMessages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState(false);
    const [error, setError] = useState("");

    const loadTicket = useCallback(async (quiet = false) => {
        try {
            if (!quiet) setLoading(true);

            const [ticketResponse, messagesResponse] = await Promise.all([
                api.get(`/support/${id}`),
                api.get(`/support/${id}/messages`)
            ]);

            setTicket(ticketResponse.data?.ticket || ticketResponse.data?.data || ticketResponse.data);
            setMessages(messagesResponse.data?.messages || []);
            setError("");
        } catch (loadError) {
            if (!quiet) {
                setError(loadError.response?.data?.message || "Failed to load support ticket.");
            }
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
            await api.post(`/support/${id}/messages`, { message });
            await loadTicket(true);
            return true;
        } catch (sendError) {
            alert(sendError.response?.data?.message || "Failed to send your reply.");
            return false;
        } finally {
            setSending(false);
        }
    };

    if (loading) {
        return (
            <div className="ticket-details">
                <h2>Loading Ticket...</h2>
            </div>
        );
    }

    if (error || !ticket) {
        return (
            <div className="ticket-details">
                <div className="ticket-card">
                    <h2>{error || "Ticket not found."}</h2>
                    <Link to="/my-tickets">Back to my tickets</Link>
                </div>
            </div>
        );
    }

    return (
        <div className="ticket-details">
            <div className="ticket-card">
                <Link to="/my-tickets" className="ticket-back-link">← My tickets</Link>

                <h1>{ticket.subject || "Support Ticket"}</h1>

                <div className="ticket-info">
                    <p><strong>Category:</strong> {ticket.category || "-"}</p>
                    <p><strong>Priority:</strong> {ticket.priority || "-"}</p>
                    <p>
                        <strong>Status:</strong>{" "}
                        <span className={`status ${ticket.status ? ticket.status.toLowerCase() : ""}`}>
                            {ticket.status || "Unknown"}
                        </span>
                    </p>
                    <p><strong>Created:</strong> {ticket.createdAt ? new Date(ticket.createdAt).toLocaleString() : "-"}</p>
                </div>

                <h2 className="ticket-convo-title">Conversation</h2>

                <SupportConversation
                    messages={messages}
                    side="user"
                    closed={ticket.status === "Closed"}
                    onSend={sendReply}
                    sending={sending}
                />
            </div>
        </div>
    );
}

export default TicketDetails;
