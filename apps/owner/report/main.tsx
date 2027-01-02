// Owns the start of the report page that opens inside Telegram (/report/): a page of its own in the owner app's build, with no
// router, no sign-in and none of the owner app's requests, so it opens fast on a phone. Excludes the screens (app.tsx).
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/components/styles.css?report"; // the shared styles with this page's classes only (apps/shared/tailwind-sources.ts)
import "./fonts.css";
import { ReportApp } from "./app";
import { telegram } from "./telegram";

const app = telegram();
app?.ready?.();
app?.expand?.();
app?.setHeaderColor?.("#ffffff");
app?.setBackgroundColor?.("#ffffff");

createRoot(document.getElementById("root")!).render(<StrictMode><ReportApp /></StrictMode>);
