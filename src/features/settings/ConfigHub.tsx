import { useState } from "react";
import SettingsPage from "./SettingsPage";
import AuditPage from "./AuditPage";
import CutoffPage from "./CutoffPage";

export default function ConfigHub() {
  const [t, setT] = useState(0);
  return (<div className="space-y-4"><div className="flex gap-1 border-b">{["Datos de la academia", "Corte y saldo inicial", "Auditoría"].map((x, i) => <button key={x} onClick={() => setT(i)} className={`px-3 py-2 text-sm ${t === i ? "border-b-2 border-gold font-semibold text-brand" : "text-slate-500"}`}>{x}</button>)}</div>{t === 0 ? <SettingsPage /> : t === 1 ? <CutoffPage /> : <AuditPage />}</div>);
}
