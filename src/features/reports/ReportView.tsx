import { useState } from "react";
import { Report, RSTATUS } from "./reportData";
import { downloadReportPdf } from "./reportPdf";

const sc = (n: number | null) => n === null || n === undefined ? "—" : n.toFixed(1);
export default function ReportView({ r, pdf = false }: { r: Report; pdf?: boolean }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const go = async () => { setBusy(true); setErr(""); try { await downloadReportPdf(r); } catch { setErr("No se pudo generar el PDF. Inténtalo de nuevo."); } finally { setBusy(false); } };
  return (
    <div className="card space-y-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-brand">{r.studentName} · Mes {r.monthIndex} <span className="font-normal text-slate-500">({RSTATUS[r.status]})</span></h2>
        {pdf && <button className="btn-gold" onClick={go} disabled={busy}>{busy ? "Generando…" : "Descargar PDF"}</button>}</div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-700">{err}</p>}
      <p><b>Maestro:</b> {r.teacherName} · <b>Grupo:</b> {r.groupName} ({r.programName})</p>
      <p><b>Asistencia:</b> {r.attendancePct === null ? "—" : r.attendancePct + "%"} · <b>Progreso:</b> {r.progressPct}% · {r.singleEval ? <><b>Evaluación:</b> {sc(r.writtenScore)} · </> : <><b>Escrito:</b> {sc(r.writtenScore)} · <b>Oral:</b> {sc(r.oralScore)} · </>}<b>Mensual:</b> {sc(r.monthlyScore)}</p>
      {([["Temas estudiados", r.topics], ["Fortalezas", r.strengths], ["Áreas de mejora", r.improvements], ["Recomendaciones", r.recommendations], ["Comentarios del maestro", r.comments]] as const).map(([t, v]) => <div key={t}><b>{t}:</b> <span className="whitespace-pre-wrap">{v || "—"}</span></div>)}
    </div>
  );
}
