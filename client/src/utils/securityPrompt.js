/* =========================================================
   SMALL CODE PROMPT
   A plain pop-up that asks for a code and resolves with the
   typed value, or null when cancelled. Used for the role
   change code that is emailed to the super admin.
========================================================= */

export function askForCode({ title, message, placeholder = "6-digit code", confirmText = "Confirm" }) {
    return new Promise((resolve) => {
        const overlay = document.createElement("div");
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-modal", "true");
        overlay.style.cssText =
            "position:fixed;inset:0;z-index:200000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:20px;font-family:inherit";

        const box = document.createElement("form");
        box.style.cssText =
            "background:#fff;color:#0f172a;border-radius:14px;max-width:420px;width:100%;padding:24px;box-shadow:0 20px 50px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:12px";

        const heading = document.createElement("h3");
        heading.textContent = title;
        heading.style.cssText = "margin:0;font-size:19px;color:#0f172a";

        const text = document.createElement("p");
        text.textContent = message;
        text.style.cssText = "margin:0;color:#475569;line-height:1.5;font-size:14px";

        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = "numeric";
        input.autocomplete = "one-time-code";
        input.maxLength = 8;
        input.placeholder = placeholder;
        input.style.cssText =
            "padding:12px;border:1px solid #cbd5e1;border-radius:8px;font-size:20px;letter-spacing:6px;text-align:center;color:#0f172a;background:#fff";

        const row = document.createElement("div");
        row.style.cssText = "display:flex;gap:10px;justify-content:flex-end";

        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = "Cancel";
        cancel.style.cssText =
            "background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;padding:10px 16px;font-weight:600;cursor:pointer";

        const ok = document.createElement("button");
        ok.type = "submit";
        ok.textContent = confirmText;
        ok.style.cssText =
            "background:#0562be;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-weight:600;cursor:pointer";

        row.append(cancel, ok);
        box.append(heading, text, input, row);
        overlay.append(box);
        document.body.append(overlay);
        setTimeout(() => input.focus(), 30);

        const close = (value) => {
            overlay.remove();
            resolve(value);
        };

        cancel.addEventListener("click", () => close(null));
        box.addEventListener("submit", (event) => {
            event.preventDefault();
            const value = input.value.replace(/\D/g, "");
            if (value) close(value);
        });
    });
}
