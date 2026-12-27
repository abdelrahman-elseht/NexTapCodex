// Owns the owner application's authenticated shell and routes; feature behavior lives in workspace.tsx.
import "./history-first"; // first: it must listen before the router does
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { OwnerApplication } from "./workspace";
import "@/components/styles.css";
import "./phone.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <OwnerApplication />
    </BrowserRouter>
  </StrictMode>,
);
