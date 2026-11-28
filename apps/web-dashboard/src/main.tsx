import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import { Universe } from "./pages/Universe";
import { Devices } from "./pages/Devices";
import { Login } from "./pages/Login";
import { Logs, Memory, Settings, Workflows } from "./pages/Other";
import { Tasks } from "./pages/Tasks";
import { CloudAI } from "./pages/CloudAI";
import { DeviceWorkspace } from "./pages/Workspace";
import { DeveloperLab } from "./pages/DeveloperLab";
import { Diagnostics } from "./pages/Diagnostics";
import "./styles.css";

/** Every route is gated: without a valid username/password session only the sign-in screen renders. */
function Gate() {
  const { me, loading } = useAuth();
  useEffect(() => { document.body.classList.toggle("reduced-motion", !!me?.settings.reducedMotion); }, [me?.settings.reducedMotion]);
  if (loading) return <div className="empty" style={{ paddingTop: "40vh" }}>Initialising…</div>;
  if (!me) return <Login />;
  return (
    <Routes>
      <Route path="/" element={<Universe />} />
      <Route path="/devices" element={<Devices />} />
      <Route path="/tasks" element={<Tasks />} />
      <Route path="/ai" element={<CloudAI />} />
      <Route path="/remote" element={<DeviceWorkspace focus="screen" />} />
      <Route path="/files" element={<DeviceWorkspace focus="files" />} />
      <Route path="/forge" element={<DeveloperLab mode="forge" />} />
      <Route path="/rea" element={<DeveloperLab mode="rea" />} />
      <Route path="/diagnostics" element={<Diagnostics />} />
      <Route path="/workflows" element={<Workflows />} />
      <Route path="/memory" element={<Memory />} />
      <Route path="/logs" element={<Logs />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthProvider>
      {/* Hash routing works on any static host (InfinityFree included) without server rewrites. */}
      <HashRouter><Gate /></HashRouter>
    </AuthProvider>
  </StrictMode>
);
