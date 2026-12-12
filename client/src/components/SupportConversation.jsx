import { useEffect, useRef, useState } from "react";
import "./SupportConversation.css";

/*
    Chat-style support conversation used by both sides:
    - the user's ticket page (side="user")
    - the admin ticket page  (side="admin")
    Messages from "me" sit on the right.
*/

const formatTime = (value) => (value ? new Date(value).toLocaleString() : "");

function SupportConversation({ messages, side, closed, onSend, sending }) {
    const [text, setText] = useState("");
    const endRef = useRef(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ block: "nearest" });
    }, [messages.length]);

    const submit = async (event) => {
        event.preventDefault();
        const value = text.trim();
        if (!value || sending) return;
        const ok = await onSend(value);
        if (ok !== false) setText("");
    };

    return (
        <div className="support-convo">
            <div className="support-convo-list">
                {messages.length === 0 && <p className="support-convo-empty">No messages yet.</p>}

                {messages.map((message) => {
                    const mine = message.senderType === side;
                    const who = message.senderType === "admin" ? "KAD Support" : (message.senderName || "Customer");

                    return (
                        <div key={message.id} className={mine ? "support-msg mine" : "support-msg theirs"}>
                            <div className="support-msg-bubble">
                                <div className="support-msg-who">{mine ? "You" : who}</div>
                                <div className="support-msg-text">{message.message}</div>
                                <div className="support-msg-time">{formatTime(message.createdAt)}</div>
                            </div>
                        </div>
                    );
                })}
                <div ref={endRef} />
            </div>

            {closed ? (
                <div className="support-convo-closed">
                    This ticket is closed.{side === "admin" ? " Change its status to Open to reply again." : " Open a new ticket if you still need help."}
                </div>
            ) : (
                <form className="support-convo-form" onSubmit={submit}>
                    <textarea
                        rows="3"
                        maxLength={5000}
                        placeholder={side === "admin" ? "Write your reply to the customer..." : "Write a reply to KAD Support..."}
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) submit(event);
                        }}
                    />
                    <button type="submit" disabled={sending || !text.trim()}>
                        {sending ? "Sending..." : "Send Reply"}
                    </button>
                </form>
            )}
        </div>
    );
}

export default SupportConversation;
