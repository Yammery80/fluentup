import { useState } from "react";
import { Lesson, LTYPE } from "./data";

const DOW = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const COLOR = { normal: "bg-brand/10 text-brand", cultural: "bg-gold/30 text-brand", evaluacion: "bg-red-100 text-red-800" } as const;

// Calendario mensual de clases: color por tipo, ✓ si ya se impartió, tachada si se canceló.
export default function CalendarGrid({ lessons }: { lessons: Lesson[] }) {
  const first = lessons.map(l => l.date).sort()[0] ?? new Date().toISOString().slice(0, 10), now = new Date();
  const start = new Date(Math.max(new Date(first + "T00:00:00").getTime(), 0)); const [ym, setYm] = useState(() => { const c = now.getFullYear() * 12 + now.getMonth(), f = start.getFullYear() * 12 + start.getMonth(); return Math.max(c, f); });
  const y = Math.floor(ym / 12), m = ym % 12, offset = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  const byDay = new Map<number, Lesson[]>(); lessons.filter(l => l.date.startsWith(`${y}-${String(m + 1).padStart(2, "0")}`)).forEach(l => { const d = Number(l.date.slice(8)); byDay.set(d, [...(byDay.get(d) ?? []), l]); });
  return (
    <div className="card space-y-2"><div className="flex items-center justify-between"><button className="btn" onClick={() => setYm(ym - 1)} aria-label="Mes anterior">‹</button><b className="text-brand">{MES[m]} {y}</b><button className="btn" onClick={() => setYm(ym + 1)} aria-label="Mes siguiente">›</button></div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-500">{DOW.map(d => <div key={d}>{d}</div>)}</div>
      <div className="grid grid-cols-7 gap-1">{Array.from({ length: offset }, (_, i) => <div key={"o" + i} />)}{Array.from({ length: days }, (_, i) => i + 1).map(d => (
        <div key={d} className="min-h-[3.5rem] rounded border border-slate-100 p-1 text-xs"><div className="text-slate-400">{d}</div>
          {(byDay.get(d) ?? []).map(l => <div key={l.id} title={`${LTYPE[l.type]}${l.topic ? ": " + l.topic : ""}`} className={`mt-0.5 truncate rounded px-1 ${COLOR[l.type]} ${l.status === "cancelada" ? "line-through opacity-50" : ""}`}>{l.status === "impartida" ? "✓ " : ""}{l.type === "evaluacion" ? "Eval." : l.type === "cultural" ? "Cult." : "Clase"}{l.modality ? (l.modality === "S" ? " · sem" : " · fin") : ""}{l.makeupFor ? " · rep." : ""}</div>)}</div>))}</div>
      <div className="flex flex-wrap gap-3 text-xs text-slate-600"><span className="rounded bg-brand/10 px-2">Clase normal</span><span className="rounded bg-gold/30 px-2">Cultural</span><span className="rounded bg-red-100 px-2">Evaluación</span><span>✓ impartida</span></div></div>
  );
}
