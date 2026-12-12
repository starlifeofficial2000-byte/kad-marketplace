import { Link } from "react-router-dom";
import "./UserDetailsSections.css";

/*
    Extra sections on the admin View User page:
    full account details, seller verification, payments,
    promotions, advertisements, support tickets, reports and reviews.
    Data comes from GET /api/admin/users/:id.
*/

const money = (value) =>
    `GH₵ ${Number(value || 0).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;

const date = (value) => (value ? new Date(value).toLocaleString() : "-");

const yesNo = (value) => (value ? "Yes" : "No");

const Badge = ({ value }) => (
    <span className={`uds-badge uds-${String(value || "none").toLowerCase().replace(/\s+/g, "-")}`}>
        {value || "-"}
    </span>
);

function Section({ title, count, children }) {
    return (
        <div className="info-card uds-card">
            <h2>
                {title}
                {count !== undefined && <span className="uds-count">{count}</span>}
            </h2>
            {children}
        </div>
    );
}

function Table({ columns, rows, empty }) {
    if (!rows || rows.length === 0) {
        return <p className="uds-empty">{empty}</p>;
    }

    return (
        <div className="uds-table-wrap">
            <table className="uds-table">
                <thead>
                    <tr>
                        {columns.map((column) => (
                            <th key={column.label}>{column.label}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, index) => (
                        <tr key={row.id || index}>
                            {columns.map((column) => (
                                <td key={column.label}>{column.render(row)}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function UserDetailsSections({ user }) {
    if (!user) return null;

    const details = [
        ["Full name", user.name],
        ["Email", user.email],
        ["Phone", user.phone],
        ["Ghana Card", user.ghanaCard],
        ["Region", user.region],
        ["City", user.city],
        ["Address", user.address],
        ["Account type", user.role === "admin" ? "Administrator" : "User"],
        ["Roles", (user.roles || []).map((role) => role?.name || role).join(", ") || "-"],
        ["Status", <Badge key="status" value={user.status} />],
        ["Email verified", yesNo(user.emailVerified)],
        ["Phone verified", yesNo(user.phoneVerified)],
        ["Two-step login", user.twoFactorEnabled ? "On" : "Off"],
        ["Failed login attempts", user.loginAttempts ?? 0],
        ["Locked until", user.lockUntil ? date(user.lockUntil) : "Not locked"],
        ["Email notifications", yesNo(user.emailNotifications)],
        ["SMS notifications", yesNo(user.smsNotifications)],
        ["Push notifications", yesNo(user.pushNotifications)],
        ["Shows phone publicly", yesNo(user.showPhone)],
        ["Free uploads used", user.freeUploadsUsed ?? 0],
        ["Saved items (wishlist)", user.wishlistCount ?? 0],
        ["Total paid to KAD", money(user.totalSpent)],
        ["Last seen", date(user.lastSeen)],
        ["Joined", date(user.createdAt)],
        ["Last updated", date(user.updatedAt)]
    ];

    const verification = user.verification;

    return (
        <div className="uds-wrap">
            <Section title="Account Details">
                <dl className="uds-details">
                    {details.map(([label, value]) => (
                        <div key={label} className="uds-detail">
                            <dt>{label}</dt>
                            <dd>{value === null || value === undefined || value === "" ? "-" : value}</dd>
                        </div>
                    ))}
                </dl>
            </Section>

            <Section title="Seller ID Verification">
                {verification ? (
                    <dl className="uds-details">
                        <div className="uds-detail"><dt>Status</dt><dd><Badge value={verification.status} /></dd></div>
                        <div className="uds-detail"><dt>Name on card</dt><dd>{verification.fullName || "-"}</dd></div>
                        <div className="uds-detail"><dt>Ghana Card number</dt><dd>{verification.ghanaCardNumber || "-"}</dd></div>
                        <div className="uds-detail"><dt>Submitted</dt><dd>{date(verification.createdAt)}</dd></div>
                        <div className="uds-detail"><dt>Reviewed</dt><dd>{date(verification.reviewedAt)}</dd></div>
                        {verification.rejectionReason && (
                            <div className="uds-detail"><dt>Rejection reason</dt><dd>{verification.rejectionReason}</dd></div>
                        )}
                        <div className="uds-detail"><dt>Documents</dt><dd><Link to="/admin/verifications">Open verification queue</Link></dd></div>
                    </dl>
                ) : (
                    <p className="uds-empty">This user has not submitted ID documents.</p>
                )}
            </Section>

            <Section title="Subscription & Payments" count={(user.payments || []).length}>
                <Table
                    empty="No subscription payments."
                    rows={user.payments}
                    columns={[
                        { label: "Reference", render: (row) => row.reference || "-" },
                        { label: "Type", render: (row) => row.type || "Subscription" },
                        { label: "Amount", render: (row) => money(row.amount) },
                        { label: "Status", render: (row) => <Badge value={row.status} /> },
                        { label: "Date", render: (row) => date(row.paidAt || row.createdAt) }
                    ]}
                />
            </Section>

            <Section title="Promotions (Boost, Featured, Express)" count={(user.promotionPayments || []).length}>
                <Table
                    empty="No promotions bought."
                    rows={user.promotionPayments}
                    columns={[
                        { label: "Type", render: (row) => row.promotionType },
                        { label: "Product", render: (row) => <Link to={`/admin/product/${row.productId}`}>#{row.productId}</Link> },
                        { label: "Amount", render: (row) => money(row.amount) },
                        { label: "Status", render: (row) => <Badge value={row.status} /> },
                        { label: "Runs until", render: (row) => date(row.expiresAt) },
                        { label: "Paid", render: (row) => date(row.paidAt || row.createdAt) }
                    ]}
                />
            </Section>

            <Section title="Advertisements" count={(user.advertisements || []).length}>
                <Table
                    empty="No advertisements."
                    rows={user.advertisements}
                    columns={[
                        { label: "Title", render: (row) => row.title },
                        { label: "Placement", render: (row) => `${row.placement || "-"} / ${row.position || "-"}` },
                        { label: "Status", render: (row) => <Badge value={row.status} /> },
                        { label: "Views / Clicks", render: (row) => `${row.impressions || 0} / ${row.clicks || 0}` },
                        { label: "Created", render: (row) => date(row.createdAt) }
                    ]}
                />
            </Section>

            <Section title="Support Tickets" count={(user.supportTickets || []).length}>
                <Table
                    empty="No support tickets."
                    rows={user.supportTickets}
                    columns={[
                        { label: "Subject", render: (row) => <Link to={`/admin/support/${row.id}`}>{row.subject}</Link> },
                        { label: "Category", render: (row) => row.category },
                        { label: "Priority", render: (row) => row.priority },
                        { label: "Status", render: (row) => <Badge value={row.status} /> },
                        { label: "Created", render: (row) => date(row.createdAt) }
                    ]}
                />
            </Section>

            <Section title="Reports Made by This User" count={(user.reportsMade || []).length}>
                <Table
                    empty="This user has not reported any product."
                    rows={user.reportsMade}
                    columns={[
                        { label: "Reason", render: (row) => row.reason },
                        { label: "Product", render: (row) => <Link to={`/admin/product/${row.productId}`}>#{row.productId}</Link> },
                        { label: "Status", render: (row) => <Badge value={row.status} /> },
                        { label: "Date", render: (row) => date(row.createdAt) }
                    ]}
                />
            </Section>

            <Section title="Reviews Received as Seller" count={(user.reviewsReceived || []).length}>
                <Table
                    empty="No reviews received."
                    rows={user.reviewsReceived}
                    columns={[
                        { label: "Rating", render: (row) => `${row.rating} / 5` },
                        { label: "Comment", render: (row) => row.comment || row.title || "-" },
                        { label: "Date", render: (row) => date(row.createdAt) }
                    ]}
                />
            </Section>

            <Section title="Reviews Written" count={(user.reviewsWritten || []).length}>
                <Table
                    empty="No reviews written."
                    rows={user.reviewsWritten}
                    columns={[
                        { label: "Rating", render: (row) => `${row.rating} / 5` },
                        { label: "Comment", render: (row) => row.comment || row.title || "-" },
                        { label: "Date", render: (row) => date(row.createdAt) }
                    ]}
                />
            </Section>
        </div>
    );
}

export default UserDetailsSections;
