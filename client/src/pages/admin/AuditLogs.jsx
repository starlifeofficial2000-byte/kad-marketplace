import { useEffect, useState } from "react";
import api from "../../config/axios";

import "./AuditLogs.css";

function AuditLogs() {

    const [logs, setLogs] = useState([]);

    const [loading, setLoading] = useState(true);

    const [error, setError] = useState("");

    const [search, setSearch] = useState("");


    /* ==========================================
       LOAD AUDIT LOGS
    ========================================== */

    useEffect(() => {

        loadLogs();

    }, []);


    const loadLogs = async () => {

        try {

            setLoading(true);

            setError("");


            const response = await api.get(
                "/admin/audit-logs"
            );


            const data = response.data;


            if (data.success) {

                setLogs(data.logs || []);

            } else if (Array.isArray(data)) {

                setLogs(data);

            } else {

                setLogs([]);

            }

        }

        catch (error) {

            console.error(
                "AUDIT LOG ERROR:",
                error.response?.data || error.message
            );


            setError(

                error.response?.data?.message ||

                "Failed to load audit logs."

            );

        }

        finally {

            setLoading(false);

        }

    };


    /* ==========================================
       EXPORT (Excel opens the .csv file; PDF uses
       the browser's "Save as PDF" print option)
    ========================================== */

    const exportRows = () =>
        filteredLogs.map((log) => [
            log.createdAt ? new Date(log.createdAt).toLocaleString() : "",
            log.admin?.name || log.adminName || "System",
            log.admin?.email || "",
            log.action || "",
            log.entity || "",
            log.entityId ?? "",
            log.description || "",
            log.ipAddress || ""
        ]);

    const EXPORT_HEADERS = ["Date", "Administrator", "Email", "Action", "Entity", "Entity ID", "Description", "IP Address"];

    const exportExcel = () => {
        const escape = (value) => `"${String(value).replace(/"/g, '""')}"`;
        const lines = [EXPORT_HEADERS, ...exportRows()].map((row) => row.map(escape).join(","));
        const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `kad-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const exportPdf = () => {
        const escapeHtml = (value) =>
            String(value)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");
        const rows = exportRows()
            .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
            .join("");
        const win = window.open("", "_blank");
        if (!win) {
            alert("Please allow pop-ups to export the PDF.");
            return;
        }
        win.document.write(`<!DOCTYPE html><html><head><title>KAD Audit Logs</title>
            <style>body{font-family:Arial,sans-serif;font-size:11px}table{width:100%;border-collapse:collapse}
            th,td{border:1px solid #ccc;padding:4px;text-align:left}th{background:#eee}</style></head>
            <body><h2>KAD Marketplace Audit Logs</h2><p>Exported ${escapeHtml(new Date().toLocaleString())}</p>
            <table><thead><tr>${EXPORT_HEADERS.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
            <tbody>${rows}</tbody></table></body></html>`);
        win.document.close();
        win.focus();
        win.print();
    };

    /* ==========================================
       SEARCH / FILTER
    ========================================== */

    const filteredLogs = logs.filter((log) => {

        const keyword = search.toLowerCase();


        return (

            log.action
                ?.toLowerCase()
                .includes(keyword)

            ||

            log.entity
                ?.toLowerCase()
                .includes(keyword)

            ||

            log.admin?.name
                ?.toLowerCase()
                .includes(keyword)

            ||

            log.admin?.email
                ?.toLowerCase()
                .includes(keyword)

            ||

            log.ipAddress
                ?.toLowerCase()
                .includes(keyword)

            ||

            log.description
                ?.toLowerCase()
                .includes(keyword)

        );

    });


    /* ==========================================
       LOADING
    ========================================== */

    if (loading) {

        return (

            <div className="audit-page">

                <div className="audit-loading">

                    Loading Audit Logs...

                </div>

            </div>

        );

    }


    /* ==========================================
       PAGE
    ========================================== */

    return (

        <div className="audit-page">


            {/* HEADER */}

            <div className="audit-header">

                <div>

                    <h1>

                        Audit Logs

                    </h1>

                    <p>

                        Monitor administrator activities across the marketplace.

                    </p>

                </div>


                <input

                    type="text"

                    placeholder="Search audit logs..."

                    value={search}

                    onChange={(e) =>
                        setSearch(e.target.value)
                    }

                />

            </div>


            {/* ACTIONS */}

            <div className="audit-actions">

                <button

                    className="refresh-btn"

                    onClick={loadLogs}

                >

                    ↻ Refresh

                </button>


                <button

                    className="export-btn"

                    onClick={exportExcel}

                    disabled={filteredLogs.length === 0}

                >

                    Export Excel

                </button>


                <button

                    className="export-btn"

                    onClick={exportPdf}

                    disabled={filteredLogs.length === 0}

                >

                    Export PDF

                </button>

            </div>


            {/* ERROR */}

            {

                error && (

                    <div className="audit-error">

                        {error}

                    </div>

                )

            }


            {/* TABLE */}

            <div className="audit-table-wrapper">

                <table className="audit-table">

                    <thead>

                        <tr>

                            <th>

                                Administrator

                            </th>

                            <th>

                                Action

                            </th>

                            <th>

                                Entity

                            </th>

                            <th>

                                IP Address

                            </th>

                            <th>

                                Description

                            </th>

                            <th>

                                Date

                            </th>

                        </tr>

                    </thead>


                    <tbody>

                        {

                            filteredLogs.length === 0

                                ?

                                (

                                    <tr>

                                        <td

                                            colSpan="6"

                                            style={{

                                                textAlign: "center",

                                                padding: "40px"

                                            }}

                                        >

                                            No audit logs found.

                                        </td>

                                    </tr>

                                )

                                :

                                (

                                    filteredLogs.map((log) => (

                                        <tr

                                            key={log.id}

                                        >

                                            <td>

                                                {

                                                    log.admin?.name ||

                                                    log.admin?.email ||

                                                    "System"

                                                }

                                            </td>


                                            <td>

                                                <span

                                                    className="action-badge"

                                                >

                                                    {

                                                        log.action || "-"

                                                    }

                                                </span>

                                            </td>


                                            <td>

                                                {

                                                    log.entity || "-"

                                                }

                                            </td>


                                            <td>

                                                {

                                                    log.ipAddress || "-"

                                                }

                                            </td>


                                            <td>

                                                {

                                                    log.description || "-"

                                                }

                                            </td>


                                            <td>

                                                {

                                                    log.createdAt

                                                        ?

                                                        new Date(

                                                            log.createdAt

                                                        ).toLocaleString()

                                                        :

                                                        "-"

                                                }

                                            </td>

                                        </tr>

                                    ))

                                )

                        }

                    </tbody>

                </table>

            </div>


        </div>

    );

}


export default AuditLogs;