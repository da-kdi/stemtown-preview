import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./index.css";
import { AppShell } from "@/standalone/AppShell";
import { StemtownDashboard } from "@/features/stemtown/StemtownShell";

const qc = new QueryClient();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AppShell>
        <StemtownDashboard />
      </AppShell>
    </QueryClientProvider>
  </StrictMode>,
);
