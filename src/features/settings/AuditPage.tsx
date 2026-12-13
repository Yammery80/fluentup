import { useEffect, useState } from "react";
import { QueryDocumentSnapshot, collection, getDocs, limit, orderBy, query, startAfter } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { downloadCsv } from "../finance/financeData";

interface Log { id: string; action: string; actor: string; target: string; detail: unknown; at?: { toDate(): Date } }
const when = (l: Log) => l.at ? new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(l.at.toDate()) : "…";

// Bitácora de auditoría (solo administrador): quién hizo qué y cuándo, con importes anterior y nuevo cuando aplica.
export default function AuditPage() {
  const [rows, setRows] = useState<Log[]>([]); const [names, setNames] = useState<Map<string, string>>(new Map()); const [last, setLast] = useState<QueryDocumentSnapshot | null>(null);
  const [more, setMore] = useState(true); const [q, setQ] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [open, setOpen] = useState("");
  const load = async (reset = false) => {
    setBusy(true); setErr("");
    try {
      const s = await getDocs(query(collection(db, "auditLogs"), orderBy("at", "desc"), ...(last && !reset ? [startAfter(last)] : []), limit(100)));
      setRows(r => [...(reset ? [] : r), ...s.docs.map(d => ({ ...d.data(), id: d.id }) as Log)]); setLast(s.docs[s.docs.length - 1] ?? null); setMore(s.size === 100);
      if (!names.size) setNames(new Map((await getDocs(query(collection(db, "users"), limit(500)))).docs.map(d => [d.id, String(d.data().displayName ?? d.data().email ?? d.id)] as const)));
    } catch { setErr("No se pudo cargar la auditoría."); } finally { setBusy(false); }
  };
  useEffect(() => { load(true); }, []);
  const who = (id: string) => names.get(id) ?? id.slice(0, 8);
  const shown = rows.filter(r => (r.action + who(r.actor) + r.target + JSON.stringify(r.detail)).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-4"><div className="flex flex-wrap items-center gap-3"><input className="input max-w-xs" placeholder="Buscar acción, persona o folio" value={q} onChange={e => setQ(e.target.value)} />
      <button className="btn-gold" onClick={() => downloadCsv("auditoria.csv", ["Fecha", "Acción", "Quién", "Objeto", "Detalle"], shown.map(r => [when(r), r.action, who(r.actor), r.target, JSON.stringify(r.detail)]))}>Exportar CSV</button></div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Fecha</th><th>Acción</th><th>Quién</th><th>Objeto</th><th></th></tr></thead><tbody>
        {shown.length === 0 && !busy && <tr><td className="p-4 text-slate-500" colSpan={5}>Sin registros.</td></tr>}
        {shown.map(r => <><tr key={r.id} className="border-t"><td className="p-3 whitespace-nowrap">{when(r)}</td><td>{r.action}</td><td>{who(r.actor)}</td><td className="max-w-[10rem] truncate">{r.target}</td><td className="pr-3 text-right"><button className="text-brand underline" onClick={() => setOpen(open === r.id ? "" : r.id)}>Detalle</button></td></tr>
          {open === r.id && <tr key={r.id + "d"} className="bg-mist"><td colSpan={5} className="p-3"><pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(r.detail, null, 2)}</pre></td></tr>}</>)}</tbody></table></div>
      {more && <button className="btn" onClick={() => load()} disabled={busy}>{busy ? "Cargando…" : "Cargar más"}</button>}</div>
  );
}
