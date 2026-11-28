import { useState } from "react";
import { Link } from "react-router-dom";
import { API_URL, Api, runControl } from "../api";
import { Layout } from "../components/Layout";

type Check = { label: string; state: "ok" | "warn" | "error"; detail: string };

/** All checks call the real authenticated API and show observed results. */
export function Diagnostics() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [devices, setDevices] = useState<{ id: string; name: string; online: boolean }[]>([]);
  const [message, setMessage] = useState("JARVIS diagnostic message: hello from the dashboard");
  const [result, setResult] = useState("");
  const add = (label: string, state: Check["state"], detail: string) => setChecks((old) => [...old, { label, state, detail }]);
  const inspect = async () => {
    setBusy(true); setChecks([]); setResult("");
    if (!API_URL) { add("Backend", "error", "No API URL. Configure InfinityFree htdocs/config.js for the Supabase function."); setBusy(false); return; }
    try { const h = await Api.health(); add("API health", h.ok ? "ok" : "error", `${API_URL} · HTTP success=${h.ok}`); }
    catch (e: any) { add("API health", "error", e.message); }
    try { const me = await Api.me(); add("Account session", "ok", `Authenticated as ${me.user.username}`); }
    catch (e: any) { add("Account session", "error", e.message); }
    try {
      const ai = await Api.aiStatus();
      add("Central AI", ai.enabled ? "ok" : "warn", ai.enabled ? "Approved ChatGPT connection ready" :
        !ai.configured ? "Approved hosted OAuth client ID is not configured" : ai.connected ? "Required AI scopes were not granted" : "Sign in to ChatGPT under Settings");
    } catch (e: any) { add("Central AI", "error", e.message); }
    try {
      const list = await Api.devices();
      setDevices(list.devices);
      const online = list.devices.filter((d) => d.online);
      add("Device relay", online.length ? "ok" : "warn", `${online.length} of ${list.devices.length} enrolled PCs online`);
      if (!online.length) setSelected("");
      else setSelected((old) => online.some((d) => d.id === old) ? old : online[0].id);
    } catch (e: any) { add("Device relay", "error", e.message); }
    try { const t = await Api.tasks("?limit=10"); add("Tasks API", "ok", `${t.tasks.length} recent tasks returned`); }
    catch (e: any) { add("Tasks API", "error", e.message); }
    setBusy(false);
  };
  const testPopup = async () => {
    if (!selected || !message.trim() || busy) return;
    setBusy(true); setResult("Waiting for Windows agent acknowledgment…");
    try {
      const r = await runControl(selected, "message.show", { title: "JARVIS diagnostics", body: message.trim() }, 120_000);
      setResult(r?.shown ? "Confirmed by agent: message window appeared on the target PC." : "Task returned without a confirmed popup; inspect Tasks and the agent logs.");
    } catch (e: any) { setResult(`Popup test failed: ${e.message}`); }
    finally { setBusy(false); }
  };
  return <Layout title="Connection Diagnostics">
    <div className="panel">
      <div className="panel-title">Live backend and device health</div>
      <p className="note">This tests the real central API, account session, provider connection and device relay. Every result is observed, not simulated.</p>
      <button className="btn" disabled={busy} onClick={inspect}>{busy ? "Testing…" : "Run connectivity checks"}</button>
      <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
        {checks.map((c) => <div className="row" key={c.label} style={{ alignItems: "flex-start", borderBottom: "1px solid var(--line)", padding: "8px 0" }}>
          <span className={`dot ${c.state === "ok" ? "ok" : c.state === "warn" ? "warn" : "bad"}`} style={{ marginTop: 7 }} />
          <div><strong>{c.label}</strong><div className="note">{c.detail}</div></div>
        </div>)}
      </div>
    </div>
    <div className="panel">
      <div className="panel-title">End-to-end Windows popup test</div>
      <p className="note">Sends an actual authenticated message task to an online, paired PC and waits for the agent to report a visible popup. If it fails, the underlying reason is shown below.</p>
      <div className="field"><label htmlFor="diag-device">Target PC</label><select id="diag-device" className="input" value={selected} onChange={(e) => setSelected(e.target.value)}>
        {devices.filter((d) => d.online).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
      </select></div>
      <div className="row"><input className="input" value={message} onChange={(e) => setMessage(e.target.value)} style={{ flex: 1 }} maxLength={1000} />
        <button className="btn" disabled={busy || !selected || !message.trim()} onClick={testPopup}>Send test</button></div>
      {result && <p className="note" role="status">{result} <Link to="/tasks">View task history</Link></p>}
      {!devices.length && <p className="note">Run connectivity checks first, then choose an online PC. Screen access can be tested in <Link to="/remote">Remote Desktop</Link> and always requires PC-side consent.</p>}
    </div>
  </Layout>;
}
