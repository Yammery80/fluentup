import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { saveSettingsFn, errText } from "../../lib/api";
import { DEFAULT_SITE, Site, useSite } from "../public/siteData";

type Pair = { a: string; b: string };
// Editor de la página pública: directora y administrador cambian el contenido sin tocar código. Cada guardado queda en la auditoría.
export default function SiteEditor() {
  const cur = useSite(); const [f, setF] = useState<Site>(DEFAULT_SITE); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { setF(cur); }, [JSON.stringify(cur)]);
  const txt = (k: keyof Site, label: string, rows = 2) => <label className="block text-sm font-medium">{label}<textarea className="input mt-1" rows={rows} value={f[k] as string} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>;
  const rm = <T,>(arr: T[], i: number) => arr.filter((_, j) => j !== i);
  async function save() {
    setMsg(null); setBusy(true);
    try {
      const r = await saveSettingsFn({ doc: "site", data: { ...f, englishPoints: f.englishPoints.map(x => x.trim()).filter(Boolean),
        computingCourses: f.computingCourses.filter(x => x.name.trim()), benefits: f.benefits.filter(x => x.title.trim()), faq: f.faq.filter(x => x.q.trim() && x.a.trim()) } });
      setMsg({ ok: true, t: r.data.changed ? "Cambios publicados. Ya se ven en la página pública." : "No había cambios nuevos." });
    } catch (e) { setMsg({ ok: false, t: errText(e) }); } finally { setBusy(false); }
  }
  const rows = (title: string, list: Pair[], set: (l: Pair[]) => void, la: string, lb: string) => (
    <div className="space-y-2"><h3 className="font-semibold text-brand">{title}</h3>
      {list.map((x, i) => <div key={i} className="grid gap-2 md:grid-cols-[1fr_2fr_auto]"><input className="input" placeholder={la} value={x.a} onChange={e => set(list.map((y, j) => j === i ? { ...y, a: e.target.value } : y))} />
        <input className="input" placeholder={lb} value={x.b} onChange={e => set(list.map((y, j) => j === i ? { ...y, b: e.target.value } : y))} /><button className="text-red-700 underline" onClick={() => set(rm(list, i))}>Quitar</button></div>)}
      <button className="text-sm text-brand underline" onClick={() => set([...list, { a: "", b: "" }])}>+ Agregar</button></div>);
  return (
    <div className="max-w-3xl space-y-5"><div className="flex items-center justify-between"><h1 className="text-2xl font-bold text-brand">Página pública</h1><Link to="/" target="_blank" className="text-sm text-brand underline">Ver la página</Link></div>
      <p className="text-sm text-slate-600">Los precios se publican desde Académico → Programas («Publicar en el sitio»); el logo, WhatsApp y datos de contacto, desde Configuración.</p>
      <div className="card space-y-4">
        <label className="block text-sm font-medium">Título principal<input className="input mt-1" value={f.heroTitle} onChange={e => setF({ ...f, heroTitle: e.target.value })} /></label>
        {txt("heroSubtitle", "Subtítulo")}{txt("about", "Nosotros", 4)}{txt("englishIntro", "Cursos de inglés: introducción")}
        <div className="space-y-2"><h3 className="font-semibold text-brand">Cursos de inglés: puntos destacados</h3>
          {f.englishPoints.map((x, i) => <div key={i} className="flex gap-2"><input className="input" value={x} onChange={e => setF({ ...f, englishPoints: f.englishPoints.map((y, j) => j === i ? e.target.value : y) })} /><button className="text-red-700 underline" onClick={() => setF({ ...f, englishPoints: rm(f.englishPoints, i) })}>Quitar</button></div>)}
          <button className="text-sm text-brand underline" onClick={() => setF({ ...f, englishPoints: [...f.englishPoints, ""] })}>+ Agregar</button></div>
        {txt("computingIntro", "Cursos de computación: introducción")}
        {rows("Cursos de computación", f.computingCourses.map(x => ({ a: x.name, b: x.text })), l => setF({ ...f, computingCourses: l.map(x => ({ name: x.a, text: x.b })) }), "Nombre del curso", "Descripción")}
        {rows("Beneficios", f.benefits.map(x => ({ a: x.title, b: x.text })), l => setF({ ...f, benefits: l.map(x => ({ title: x.a, text: x.b })) }), "Título", "Texto")}
        {txt("pricingNote", "Nota debajo de los costos")}
        {rows("Preguntas frecuentes", f.faq.map(x => ({ a: x.q, b: x.a })), l => setF({ ...f, faq: l.map(x => ({ q: x.a, a: x.b })) }), "Pregunta", "Respuesta")}
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{msg.t}</p>}
        <div className="flex gap-2"><button className="btn-primary" onClick={save} disabled={busy}>{busy ? "Publicando…" : "Guardar y publicar"}</button><button className="btn" onClick={() => setF(DEFAULT_SITE)}>Restaurar texto inicial</button></div></div></div>
  );
}
