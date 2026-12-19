export type ToastState = "progress" | "success" | "error";
export type ToastLink = { href: string; text: string };

/**
 * Shows Film Tracker's message at the top of the page, inside the fullscreen player too, replacing
 * the one before. Progress stays until replaced; an outcome hides after 10 s or on Close.
 *
 * The service worker injects this function on its own, so it must not use anything from outside
 * its body. Always run it in the page's `MAIN` world, where the collector runs it too, so both
 * see the same hide timer.
 */
export function showToast(message: string, state: ToastState, link: ToastLink | null): void {
  type Host = HTMLElement & { hideTimer?: number };
  const id = "film-tracker-toast";
  let host = document.getElementById(id) as Host | null;
  if (!host) {
    const created: Host = document.createElement("div");
    created.id = id;
    // A shadow root keeps the page's styles out. Colors are DESIGN.md's toast tones.
    created.attachShadow({ mode: "open" }).innerHTML = `
      <style>
        :host { all: initial; position: fixed; top: 20px; left: 50%; transform: translateX(-50%);
          z-index: 2147483647; }
        .toast { display: flex; align-items: center; gap: 12px; max-width: min(640px, 90vw);
          padding: 10px 12px 10px 16px; border-radius: 8px; border-left: 4px solid transparent;
          background: #e5e1e6; color: #303034; box-shadow: 0 8px 32px rgb(0 0 0 / 25%);
          font: 16px/1.4 system-ui, sans-serif; }
        .toast.success { border-left-color: hsl(161, 92%, 25%); }
        .toast.error { border-left-color: hsl(0, 75%, 51%); }
        p { margin: 0; }
        a { color: hsl(220, 89%, 53%); font-weight: 500; white-space: nowrap; }
        a:empty { display: none; }
        button { font: 500 14px system-ui, sans-serif; color: #303034; background: none; border: 0;
          border-radius: 8px; padding: 8px 12px; cursor: pointer; }
        button:hover { background: rgb(0 0 0 / 8%); }
        a:focus-visible, button:focus-visible { outline: 2px solid hsl(217, 93%, 72%); outline-offset: 3px; }
      </style>
      <div class="toast"><p></p><a target="_blank" rel="noopener"></a><button type="button">Close</button></div>`;
    created.shadowRoot?.querySelector("button")?.addEventListener("click", () => created.remove());
    host = created;
  }
  // Appending again moves it into the fullscreen element when the player is fullscreen.
  (document.fullscreenElement ?? document.body).append(host);

  const root = host.shadowRoot as ShadowRoot;
  (root.querySelector(".toast") as HTMLElement).className = `toast ${state}`;
  const text = root.querySelector("p") as HTMLElement;
  text.setAttribute("role", state === "error" ? "alert" : "status");
  text.textContent = message;
  const anchor = root.querySelector("a") as HTMLAnchorElement;
  anchor.textContent = link?.text ?? "";
  if (link) anchor.href = link.href;
  else anchor.removeAttribute("href");

  clearTimeout(host.hideTimer);
  const shown = host;
  if (state !== "progress") host.hideTimer = window.setTimeout(() => shown.remove(), 10_000);
}
