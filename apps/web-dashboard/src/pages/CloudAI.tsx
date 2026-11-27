import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Api } from "../api";
import { Layout } from "../components/Layout";
import { usePoll } from "../components/ui";

type Chat = { role: "assistant" | "user"; content: string; tasks?: { taskId: string; action: string; device: string }[] };

export function CloudAI() {
  const status = usePoll(() => Api.aiStatus(), 15000);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [model, setModel] = useState("");
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<Chat[]>([]);
  const [allowSensitive, setAllowSensitive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!status.data?.enabled) { setModels([]); setModel(""); return; }
    Api.aiModels().then(({ models: m }) => { setModels(m); setModel((old) => m.some((x) => x.id === old) ? old : (m[0]?.id ?? "")); })
      .catch((e) => setError(e.message));
  }, [status.data?.enabled]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const prompt = text.trim();
    if (!prompt || !model || busy) return;
    setBusy(true); setError(""); setText("");
    const prior = messages;
    setMessages([...prior, { role: "user", content: prompt }]);
    try {
      const result = await Api.aiChat({ prompt, model,
        history: prior.map((m) => ({ role: m.role, content: m.content })), allowSensitive });
      setMessages([...prior, { role: "user", content: prompt }, { role: "assistant", content: result.reply, tasks: result.dispatched }]);
    } catch (e: any) {
      setError(e.message);
      setMessages(prior);
      setText(prompt);
    } finally { setBusy(false); }
  };

  return (
    <Layout title="Cloud AI · Online dashboard brain" right={<Link to="/settings" className="btn ghost sm">Connection settings</Link>}>
      <div className="grid-2" style={{ gridTemplateColumns: "minmax(0, 1fr) 280px" }}>
        <div className="panel">
          <div className="panel-title">JARVIS · cloud intelligence <span className="right">{status.data?.enabled ? "CONNECTED" : "DISCONNECTED"}</span></div>
          {!status.data?.enabled ? <div className="empty">
            {status.data?.connected ? "ChatGPT signed in, but plan usage permission was not granted. Reconnect and approve the cloud AI scopes." :
              status.data?.configured ? "The hosted OAuth client is ready. Sign in to ChatGPT once in Settings; the connected Windows PCs do not need local Codex sign-ins." :
                "Cloudflare has no approved OpenAI OAuth client ID. Configure the approved hosted-app client in the Worker first, then sign in on this dashboard. Windows Codex login cannot substitute for this."}
            <div style={{ marginTop: 14 }}><Link className="btn" to="/settings">Connect dashboard AI</Link></div>
          </div> : <>
            <div className="row" style={{ marginBottom: 14 }}>
              <label className="note" htmlFor="ai-model">Model</label>
              <select id="ai-model" className="input" style={{ flex: 1 }} value={model} onChange={(e) => setModel(e.target.value)}>
                {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <button className="btn ghost sm" onClick={() => setMessages([])}>New chat</button>
            </div>
            <div aria-live="polite" style={{ minHeight: 250, maxHeight: "50vh", overflowY: "auto", display: "grid", gap: 12, alignContent: "start", marginBottom: 20 }}>
              {messages.length === 0 && <div className="empty">Ask JARVIS about anything, or instruct it to operate a paired PC by its name. You'll see queued device tasks here and their outcomes on the Tasks page.</div>}
              {messages.map((m, i) => <div key={i} style={{ padding: 14, border: "1px solid var(--border)", borderRadius: 12, background: m.role === "user" ? "rgba(0,229,255,.07)" : "rgba(255,255,255,.03)" }}>
                <div className="hud-label" style={{ marginBottom: 8 }}>{m.role === "user" ? "YOU" : "JARVIS"}</div>
                <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{m.content}</div>
                {m.tasks?.map((t) => <div className="note" key={t.taskId} style={{ marginTop: 8 }}>
                  Queued {t.action} on {t.device} · <Link to="/tasks">View task</Link>
                </div>)}
              </div>)}
              {busy && <p className="note">JARVIS is thinking…</p>}
            </div>
            <form onSubmit={send}>
              <div className="row">
                <input className="input" style={{ flex: 1 }} value={text} onChange={(e) => setText(e.target.value)}
                  placeholder="Jarvis, show system info from ARYAN_TUF…" maxLength={6000} />
                <button className="btn" disabled={!text.trim() || !model || busy}>{busy ? "Working…" : "Send"}</button>
              </div>
              <label className="check" style={{ marginTop: 14 }}>
                <input type="checkbox" checked={allowSensitive} onChange={(e) => setAllowSensitive(e.target.checked)} />
                Allow sensitive PC commands in this chat (power, terminal, file changes, screen). Device permission limits still apply.
              </label>
            </form>
          </>}
          {error && <div className="error-box" style={{ marginTop: 12 }}>{error}</div>}
        </div>
        <div className="panel" style={{ alignSelf: "start" }}>
          <div className="panel-title">How it works</div>
          <p className="note">The model connects directly to this cloud dashboard using an approved ChatGPT OAuth connection. JARVIS queues actions through Cloudflare to your enrolled Windows PCs.</p>
          <p className="note">Commands only reach PCs paired with your account. The agents enforce their own permission ceilings and screen-sharing consent.</p>
          <p className="note">A task being queued is not proof it completed. View live progress and errors in <Link to="/tasks">Tasks</Link>.</p>
        </div>
      </div>
    </Layout>
  );
}
