import { useState } from "react";
import { Link } from "react-router-dom";
import { Api } from "../api";
import { Layout } from "../components/Layout";
import { usePoll } from "../components/ui";

/** Real, authenticated task dispatch. Unavailable AI capabilities are never simulated. */
export function DeveloperLab({ mode }: { mode: "forge" | "rea" }) {
  const { data } = usePoll(() => Api.devices(), 7000);
  const [deviceId, setDeviceId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState("");
  const options = (data?.devices ?? []).filter((d) => d.online);
  const selected = options.find((d) => d.id === deviceId) ?? options[0];
  const dispatch = async () => {
    if (!prompt.trim() || !selected || working) return;
    setWorking(true); setResult("");
    try {
      const r = await Api.createTask({ prompt, deviceId: selected.id, kind: "agent", source: "web" });
      setResult(`Task ${r.task.id} queued for ${selected.name}. This does not mean it finished — inspect Tasks for the real device result.`);
      setPrompt("");
    } catch (e: any) { setResult(`Could not start task: ${e.message}`); }
    finally { setWorking(false); }
  };
  return <Layout title={mode === "forge" ? "JARVIS FORGE · Create & Code" : "REA · Authorized Analysis"}>
    <div className="panel">
      <div className="panel-title">{mode === "forge" ? "Build in your approved workspace" : "Developer analysis"}</div>
      <p className="note">{mode === "forge" ?
        "Create websites, programs and project files using the selected device's real coding agent. Its workspace and terminal permissions still apply." :
        "REA is an optional MIT-licensed reverse-engineering tool. Install and authorize it separately on your Master PC (Node 22.23.4+, 24.22.1+, or 26.12.1+). JARVIS does not pretend to run REA when it is unavailable."}</p>
      {mode === "rea" && <p className="note" style={{ fontFamily: "var(--mono)" }}>Master terminal: jarvis rea &lt;absolute-path&gt;</p>}
      <div className="field"><label htmlFor="forge-device">Target computer</label>
        <select id="forge-device" className="input" value={selected?.id || ""} onChange={(e) => setDeviceId(e.target.value)}>
          {options.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.capabilities?.codex === "ready" ? "local AI available" : "local AI not signed in"}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor="forge-request">Task</label>
        <textarea id="forge-request" className="input" rows={5} maxLength={6000} value={prompt}
          placeholder={mode === "forge" ? "Create a React website in my approved workspace, run its tests, and report files created…" : "Analyze this authorized application and report evidence with REA (if installed and permitted)…"}
          onChange={(e) => setPrompt(e.target.value)} />
      </div>
      <button className="btn" disabled={!selected || !prompt.trim() || working} onClick={dispatch}>{working ? "Dispatching…" : "Create task on PC"}</button>
      {!options.length && <p className="note">No enrolled PC is online. Check <Link to="/devices">Devices</Link>.</p>}
      {result && <p className="note" role="status">{result} <Link to="/tasks">Open task history</Link></p>}
    </div>
  </Layout>;
}
