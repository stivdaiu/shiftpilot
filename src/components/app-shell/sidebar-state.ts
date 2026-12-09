// Shared by the root layout (server) and the sidebar toggle (client).
// Kept out of the "use client" file so the server gets the actual string.
export const SIDEBAR_STORAGE_KEY = "sidebar";

// Runs before the page paints, so a collapsed sidebar starts collapsed (no flash).
export const SIDEBAR_INIT_SCRIPT = `try{if(localStorage.getItem("${SIDEBAR_STORAGE_KEY}")==="collapsed")document.documentElement.dataset.sidebar="collapsed"}catch(e){}`;
