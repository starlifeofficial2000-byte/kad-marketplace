import { useEffect } from "react";

/*
    Makes every table inside the admin content area readable on phones.

    It copies each column heading onto the matching cell as data-label and
    marks the table with "kad-stack-table". AdminTablesMobile.css then shows
    each row as a card (label on the left, value on the right) on small screens.
    Desktop layout is not changed.
*/

const labelTable = (table) => {
    if (table.dataset.noStack === "true") return;

    const headerRow = table.querySelector("thead tr");
    if (!headerRow) return;

    const labels = [];
    Array.from(headerRow.children).forEach((th) => {
        const span = Number(th.getAttribute("colspan")) || 1;
        const text = th.textContent.trim();
        for (let i = 0; i < span; i += 1) labels.push(text);
    });

    table.classList.add("kad-stack-table");

    table.querySelectorAll("tbody tr").forEach((row) => {
        let index = 0;
        Array.from(row.children).forEach((cell) => {
            const label = labels[index] || "";
            if (cell.getAttribute("data-label") !== label) {
                cell.setAttribute("data-label", label);
            }
            if (Number(cell.getAttribute("colspan")) > 1) {
                cell.classList.add("kad-full-cell");
            }
            index += Number(cell.getAttribute("colspan")) || 1;
        });
    });
};

export default function useResponsiveTables(containerRef) {
    useEffect(() => {
        const root = containerRef.current;
        if (!root) return undefined;

        let frame = null;
        const run = () => {
            frame = null;
            root.querySelectorAll("table").forEach(labelTable);
        };
        const schedule = () => {
            if (frame === null) frame = window.requestAnimationFrame(run);
        };

        run();

        const observer = new MutationObserver(schedule);
        observer.observe(root, { childList: true, subtree: true });

        return () => {
            observer.disconnect();
            if (frame !== null) window.cancelAnimationFrame(frame);
        };
    }, [containerRef]);
}
