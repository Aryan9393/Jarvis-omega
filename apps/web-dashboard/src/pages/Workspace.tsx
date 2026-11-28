import { useState } from "react";
import { Link } from "react-router-dom";
import { Api } from "../api";
import { Layout } from "../components/Layout";
import { usePoll } from "../components/ui";
import { DeviceControl } from "./Devices";

/** One real device-control surface shared by file explorer and remote desktop navigation. */
export function DeviceWorkspace({ focus }: { focus: "screen" | "files" }) {
  const { data } = usePoll(() => Api.devices(), 5000);
  const [selected, setSelected] = useState("");
  const online = (data?.devices || []).filter((d) => d.online);
  const device = online.find((d) => d.id === selected) || online[0];
  return <Layout title={focus === "screen" ? "Remote Desktop & Messaging" : "Approved Device Files"}>
    <div className="panel">
      <div className="panel-title">Secure device session</div>
      <p className="note">Only devices enrolled in your account appear here. File operations stay inside PC-approved directories. Screen capture requires an interactive approval on the connected PC; no silent background capture occurs.</p>
      <div className="field"><label htmlFor="workspace-device">Online computer</label>
        <select id="workspace-device" className="input" value={device?.id ?? ""} onChange={(e) => setSelected(e.target.value)}>
          {online.map((d) => <option key={d.id} value={d.id}>{d.name} · agent {d.agentVersion}</option>)}
        </select>
      </div>
      {!data ? <p className="note">Checking connected devices…</p> : !device ?
        <p className="note">No online PC. Install an agent or review its connection in <Link to="/devices">Devices</Link>.</p> :
        <DeviceControl key={device.id} device={device} />}
    </div>
  </Layout>;
}
