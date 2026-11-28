import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { Api } from "../api";
import { useAuth } from "../auth";
import { Icon } from "./ui";

const NAV = [
  { to: "/", label: "Overview", icon: Icon.core, end: true },
  { to: "/ai", label: "AI Chat", icon: Icon.core },
  { to: "/devices", label: "Devices", icon: Icon.devices },
  { to: "/remote", label: "Remote Desktop", icon: Icon.devices },
  { to: "/files", label: "Files", icon: Icon.memory },
  { to: "/forge", label: "JARVIS FORGE", icon: Icon.tasks },
  { to: "/rea", label: "REA Tools", icon: Icon.core },
  { to: "/workflows", label: "Automation", icon: Icon.flows },
  { to: "/tasks", label: "Activity & Tasks", icon: Icon.tasks },
  { to: "/memory", label: "Memory", icon: Icon.memory },
  { to: "/logs", label: "Security Log", icon: Icon.logs },
  { to: "/diagnostics", label: "Diagnostics", icon: Icon.logs },
  { to: "/settings", label: "Settings", icon: Icon.settings },
];

export function Layout({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  const { me, refresh } = useAuth();
  const [busy, setBusy] = useState(false);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const paused = me?.automationPaused;

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); setPalette((open) => !open);
      } else if (event.key === "Escape") setPalette(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const choose = (to: string) => { navigate(to); setPalette(false); setQuery(""); };

  const toggle = async () => {
    setBusy(true);
    try {
      if (paused) await Api.resume();
      else if (confirm("Emergency stop: cancel every running task on every device and pause automation?")) await Api.emergencyStop();
      await refresh();
    } finally { setBusy(false); }
  };

  return (
    <>
      <div className="bg-layer bg-command" />
      <div className="grid-overlay" />
      <div className="scanline" />
      <div className="shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark" />
            <div>
              <div className="brand-name">J.A.R.V.I.S.</div>
              <div className="brand-sub">OMEGA · NEURAL COMMAND</div>
            </div>
          </div>
          <nav className="nav">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? "active" : "")}>
                {n.icon}{n.label}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-foot">
            SIGNED IN AS<br /><span style={{ color: "var(--cyan-soft)" }}>{me?.user.username}</span>
          </div>
        </aside>
        <main className="main">
          <header className="topbar">
            <h1>{title}</h1>
            <div className="spacer" />
            {right}
            <button className="btn ghost sm" onClick={() => setPalette(true)} aria-label="Open command palette">Ctrl+K</button>
            <button className={paused ? "btn amber" : "btn danger"} onClick={toggle} disabled={busy} title="Stops all automation on every device">
              {Icon.stop}{paused ? "Resume automation" : "Emergency stop"}
            </button>
          </header>
          <div className="content">
            {paused && (
              <div className="banner">
                <span className="dot warn" /> Automation is paused. Devices will not start or continue any task until you resume.
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
      {palette && <div className="command-shade" onMouseDown={(e) => { if (e.target === e.currentTarget) setPalette(false); }}>
        <div className="command-palette" role="dialog" aria-modal="true" aria-label="JARVIS command palette">
          <div className="panel-title">Quick navigation · Ctrl+K</div>
          <input autoFocus className="input" value={query} placeholder="Find a workspace, device action, AI chat…"
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") {
              const first = NAV.find((n) => n.label.toLowerCase().includes(query.toLowerCase()));
              if (first) choose(first.to);
            } }} />
          <div className="command-results">
            {NAV.filter((n) => n.label.toLowerCase().includes(query.toLowerCase())).map((n) =>
              <button key={n.to} onClick={() => choose(n.to)}>{n.icon}<span>{n.label}</span></button>)}
          </div>
        </div>
      </div>}
    </>
  );
}
