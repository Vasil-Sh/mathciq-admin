import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import "./admin-design.css";
import "./lib/toastDefaults";
import "./styles/v3-shell.css";
import "./styles/v3-dashboard.css";
import "./styles/v3-dash-v4.css";
import "./styles/v3-login.css";
import "./styles/v3-csheet.css";
import "./styles/v3-users.css";
import "./styles/v3-bets.css";
import "./styles/v3-ads.css";
import "./styles/v3-audit.css";
import "./styles/v3-payments.css";
import "./styles/v3-matches.css";
import "./styles/v3-support.css";
import "./styles/v3-settings.css";
import "./styles/v3-compact.css";
import "./styles/v3-drawer.css";
import "./styles/v3-dash-phone.css";
import "./styles/v3-users-phone.css";
import "./styles/v3-pay-phone.css";
import "./styles/v3-bets-phone.css";
import "./styles/v3-matches-phone.css";
import "./styles/v3-tg.css";
import "./styles/v3-tg-desktop.css";
import "./styles/v3-ads-phone.css";
import "./styles/v3-support-phone.css";
import "./styles/v3-audit-phone.css";
import "./styles/v3-settings-phone.css";
import "./styles/v3-dash-web.css";
import "./styles/v3-users-web.css";
import { reloadForNewVersion } from "@/components/PageErrorBoundary";
// a new deploy removed the old code files this tab still points at: reload once instead of showing an error
window.addEventListener("vite:preloadError", (e) => { if (reloadForNewVersion()) e.preventDefault(); });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
