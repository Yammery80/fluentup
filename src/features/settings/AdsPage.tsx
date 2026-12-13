import { FormEvent, useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db, auth } from "../../lib/firebase";
import { list } from "../academic/data";
import { coverSrc, isHttps } from "./bookUtils";
import { Ad, addDaysIso, adState, daysLeft, fmtDay, todayIso } from "./adUtils";

const blank = () => ({ title: "", badge: "", description: "", link: "", linkLabel: "", image: "", kind: "periodo" as Ad["kind"], start: todayIso(), days: "7" });
const CHIP: Record<string, string> = { vigente: "bg-emerald-50 text-emerald-700", permanente: "bg-brand-tint text-brand", programado: "bg-amber-50 text-amber-700", vencido: "bg-slate-100 text-slate-500", pausado: "bg-slate-100 text-slate-500" };
function status(a: Ad) { const s = adState(a);
  return s === "vigente" ? `Vigente · termina el ${fmtDay(a.endDate)} (${daysLeft(a) <= 0 ? "hoy" : `quedan ${daysLeft(a)} d`})` : s === "programado" ? `Programado · inicia el ${fmtDay(a.startDate)}` : s === "vencido" ? `Vencido el ${fmtDay(a.endDate)}` : s === "pausado" ? "Pausado (oculto)" : "Permanente"; }

// Anuncios de la primera plana del sitio (solo el administrador). Los de periodo se ocultan solos al terminar; los permanentes duran hasta que se eliminen o se pausen.
export default function AdsPage() {
  const [rows, setRows] = useState<Ad[] | null>(null); const [f, setF] = useState(blank()); const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = () => list<Ad>("siteAds").then(x => setRows(x.sort((a, b) => a.kind === b.kind ? (b.startDate || "").localeCompare(a.startDate || "") : a.kind === "permanente" ? -1 : 1))).catch(() => { setErr("No se pudieron cargar los anuncios."); setRows([]); });
  useEffect(() => { load(); }, []);
  const n = Number(f.days), validDays = Number.isInteger(n) && n >= 1 && n <= 365;
  async function save(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk("");
    const link = f.link.trim(), image = f.image.trim(), periodo = f.kind === "periodo";
    if (f.title.trim().length < 2) return setErr("Escribe el título del anuncio.");
    if (link && !isHttps(link)) return setErr("El enlace debe empezar con https://");
    if (image && !isHttps(image)) return setErr("El enlace de la imagen debe empezar con https://");
    if (periodo && !validDays) return setErr("Escribe cuántos días se mostrará (de 1 a 365).");
    if (periodo && !f.start) return setErr("Elige la fecha de inicio.");
    const data = { title: f.title.trim(), badge: f.badge.trim(), description: f.description.trim(), linkUrl: link, linkLabel: link ? (f.linkLabel.trim() || "Conocer más") : "", imageUrl: image, kind: f.kind,
      startDate: periodo ? f.start : "", endDate: periodo ? addDaysIso(f.start, n) : "", days: periodo ? n : 0, updatedBy: auth.currentUser!.uid, updatedAt: serverTimestamp() };
    setBusy(true);
    try {
      if (editing) await updateDoc(doc(db, "siteAds", editing), data); else await addDoc(collection(db, "siteAds"), { ...data, active: true, createdAt: serverTimestamp() });
      setF(blank()); setEditing(null); setOk("Anuncio guardado."); await load();
    } catch { setErr("No se pudo guardar. Revisa que el título y la descripción no sean demasiado largos."); } finally { setBusy(false); }
  }
  const toggle = async (a: Ad) => { try { await updateDoc(doc(db, "siteAds", a.id), { active: !a.active }); await load(); } catch { setErr("No se pudo cambiar el estado."); } };
  const remove = async (a: Ad) => { if (!window.confirm(`¿Eliminar el anuncio «${a.title}»?`)) return; try { await deleteDoc(doc(db, "siteAds", a.id)); await load(); } catch { setErr("No se pudo eliminar."); } };
  const edit = (a: Ad) => { setEditing(a.id); setOk(""); setErr(""); setF({ title: a.title, badge: a.badge, description: a.description, link: a.linkUrl, linkLabel: a.linkLabel, image: a.imageUrl, kind: a.kind, start: a.startDate || todayIso(), days: String(a.days || 7) }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const kindBtn = (k: Ad["kind"], title: string, text: string) => <label className={`cursor-pointer rounded-xl border p-3 text-sm ${f.kind === k ? "border-brand bg-brand-tint" : "border-slate-200"}`}><input type="radio" className="mr-2" checked={f.kind === k} onChange={() => setF({ ...f, kind: k })} /><b>{title}</b><div className="mt-1 text-xs text-slate-500">{text}</div></label>;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Anuncios del sitio</h1>
      <form onSubmit={save} className="card grid gap-3 md:grid-cols-2">
        <h2 className="font-semibold text-brand md:col-span-2">{editing ? "Editar anuncio" : "Nuevo anuncio"}</h2>
        <div className="grid gap-3 md:col-span-2 sm:grid-cols-2">{kindBtn("periodo", "Por periodo", "Se muestra los días que elijas y luego se oculta solo.")}{kindBtn("permanente", "Permanente", "Aparece en primera plana hasta que lo elimines o lo pauses.")}</div>
        <input className="input" placeholder="Título" maxLength={100} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} />
        <input className="input" placeholder="Insignia opcional (ej. Nuevo, Promoción)" maxLength={20} value={f.badge} onChange={e => setF({ ...f, badge: e.target.value })} />
        <textarea className="input md:col-span-2" rows={3} placeholder="Descripción (opcional)" maxLength={400} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
        <input className="input" type="url" placeholder="Enlace del botón (https://…)" maxLength={500} value={f.link} onChange={e => setF({ ...f, link: e.target.value })} />
        <input className="input" placeholder="Texto del botón (ej. Jugar ahora)" maxLength={30} value={f.linkLabel} onChange={e => setF({ ...f, linkLabel: e.target.value })} />
        <label className="text-xs text-slate-500">Imagen (enlace, opcional; recomendado 1280 × 720 px, horizontal)<input className="input mt-1" type="url" placeholder="https://…" maxLength={500} value={f.image} onChange={e => setF({ ...f, image: e.target.value })} /></label>
        <div className="grid h-28 place-items-center overflow-hidden rounded-xl bg-mist text-xs text-slate-400">{f.image.trim() ? <img src={coverSrc(f.image.trim())} alt="Vista previa" className="h-full w-full object-cover" /> : "Vista previa"}</div>
        {f.kind === "periodo" && <div className="grid gap-3 sm:grid-cols-2 md:col-span-2"><label className="text-xs text-slate-500">Primer día que se muestra<input className="input mt-1" type="date" value={f.start} onChange={e => setF({ ...f, start: e.target.value })} /></label>
          <label className="text-xs text-slate-500">Cuántos días se muestra<input className="input mt-1" type="number" min={1} max={365} value={f.days} onChange={e => setF({ ...f, days: e.target.value })} /></label>
          <p className="text-sm text-slate-600 sm:col-span-2">{f.start && validDays ? `Se mostrará del ${fmtDay(f.start)} al ${fmtDay(addDaysIso(f.start, n))}.` : "Elige la fecha y los días para ver cuándo termina."}</p></div>}
        <div className="flex gap-2 md:col-span-2"><button className="btn-primary" disabled={busy}>{editing ? "Guardar cambios" : "Publicar anuncio"}</button>{editing && <button type="button" className="btn" onClick={() => { setEditing(null); setF(blank()); }}>Cancelar</button>}</div>
        <p className="text-xs text-slate-500 md:col-span-2">Los anuncios vigentes aparecen justo debajo del inicio de la página pública. Si no hay ninguno vigente, esa zona no se muestra.</p></form>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead><tr><th className="p-3">Anuncio</th><th>Tipo</th><th>Estado</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={4}>Cargando…</td></tr>}{rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={4}>Aún no hay anuncios. Crea el primero con el formulario de arriba.</td></tr>}
        {rows?.map(a => <tr key={a.id}><td className="p-3"><div className="flex items-center gap-3">{a.imageUrl && <img src={coverSrc(a.imageUrl)} alt="" className="h-10 w-16 rounded bg-mist object-cover" />}<span className="font-medium">{a.title}</span></div></td>
          <td>{a.kind === "permanente" ? "Permanente" : `Por periodo (${a.days} d)`}</td><td><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${CHIP[adState(a)]}`}>{status(a)}</span></td>
          <td className="space-x-3 whitespace-nowrap pr-3 text-right"><button className="text-brand underline" onClick={() => edit(a)}>{adState(a) === "vencido" ? "Renovar" : "Editar"}</button>
            <button className="text-brand underline" onClick={() => toggle(a)}>{a.active ? "Pausar" : "Mostrar"}</button><button className="text-red-700 underline" onClick={() => remove(a)}>Eliminar</button></td></tr>)}</tbody></table></div></div>
  );
}
