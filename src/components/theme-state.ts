// Shared by the root layout (server) and the theme toggle (client). Kept out of the
// "use client" file so the layout gets the plain string, not a client reference.

export type Theme = "light" | "dark";

// localStorage key; holds "light" or "dark". Nothing saved = follow the system.
export const THEME_STORAGE_KEY = "sp-theme";

// Fired on window when the toggle changes the theme, so every toggle on the page updates.
export const THEME_EVENT = "sp-theme";

// Runs in <head> before the first paint, so a saved theme shows without a flash.
export const THEME_INIT_SCRIPT = `try { var t = localStorage.getItem("${THEME_STORAGE_KEY}"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch (e) {}`;
