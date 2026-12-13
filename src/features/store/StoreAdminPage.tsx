import { FormEvent, useEffect, useState } from "react";
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { auth, db, storage } from "../../lib/firebase";
import { formatMXN, pesosToCents } from "../../lib/money";
import { CATEGORIES, LEVELS, Product, SEED_PRODUCTS, catLabel, clearProductsCache, slugify } from "./storeData";

const MB = 1024 * 1024;
const blank = { title: "", slug: "", description: "", category: "vocabulario", level: "Pre-A1", ageMin: "4", ageMax: "8", pages: "", samplePages: "0", price: "", badge: "", featured: false, active: false };
type Files = { cover?: File; sample?: File; pdf?: File };
const complete = (p: Pick<Product, "hasFile" | "coverUrl">) => p.hasFile && !!p.coverUrl;

function upload(path: string, file: File, onPct: (n: number) => void) {
  return new Promise<void>((ok, fail) => { const t = uploadBytesResumable(ref(storage, path), file, { contentType: file.type });
    t.on("state_changed", s => onPct(Math.round((100 * s.bytesTransferred) / s.totalBytes)), fail, () => ok()); });
}

// Administración de la tienda en línea (solo administrador). Portada y muestra son públicas; el PDF completo se guarda en una carpeta privada.
export default function StoreAdminPage() {
  const [rows, setRows] = useState<Product[] | null>(null); const [f, setF] = useState(blank); const [files, setFiles] = useState<Files>({}); const [editing, setEditing] = useState<Product | null>(null);
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(""); const [formKey, setFormKey] = useState(0);
  const load = () => getDocs(collection(db, "storeProducts")).then(s => setRows(s.docs.map(d => ({ ...d.data(), id: d.id }) as Product).sort((a, b) => a.title.localeCompare(b.title)))).catch(() => { setErr("No se pudo cargar el catálogo."); setRows([]); });
  useEffect(() => { load(); }, []);
  const reset = () => { setF(blank); setFiles({}); setEditing(null); setFormKey(k => k + 1); };

  async function importSeeds() {
    setErr(""); setOk(""); setBusy("Importando…"); let n = 0;
    try { for (const s of SEED_PRODUCTS) { if ((await getDoc(doc(db, "storeProducts", s.id))).exists()) continue;
        await setDoc(doc(db, "storeProducts", s.id), { ...s, featured: s.featured ?? false, coverUrl: "", sampleUrl: "", hasFile: false, active: false, createdAt: serverTimestamp(), updatedBy: auth.currentUser!.uid }); n++; }
      setOk(n ? `Se importaron ${n} libros como borrador. Sube la portada y el PDF de cada uno para publicarlos.` : "Los libros iniciales ya estaban importados."); await load();
    } catch { setErr("No se pudo importar. ¿Ya publicaste las reglas de Firestore nuevas?"); } finally { setBusy(""); }
  }

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk("");
    const id = editing?.id ?? f.slug.trim(), n = (s: string) => Number(s);
    if (f.title.trim().length < 2) return setErr("Escribe el título.");
    if (!editing && !/^[a-z0-9-]{3,60}$/.test(id)) return setErr("La dirección (slug) solo puede tener letras minúsculas, números y guiones, de 3 a 60 caracteres.");
    if (!Number.isInteger(n(f.ageMin)) || !Number.isInteger(n(f.ageMax)) || n(f.ageMin) < 0 || n(f.ageMax) < n(f.ageMin) || n(f.ageMax) > 99) return setErr("Revisa las edades: la mínima no puede ser mayor que la máxima.");
    if (!Number.isInteger(n(f.pages)) || n(f.pages) < 1) return setErr("Escribe el número de páginas.");
    if (!Number.isInteger(n(f.samplePages)) || n(f.samplePages) < 0) return setErr("Las páginas de muestra deben ser 0 o más.");
    if (f.price.trim() === "" || !(n(f.price) >= 0)) return setErr("Escribe el precio en pesos (0 si es gratis).");
    if (files.cover && (!files.cover.type.startsWith("image/") || files.cover.size >= 2 * MB)) return setErr("La portada debe ser una imagen de menos de 2 MB.");
    if (files.sample && (files.sample.type !== "application/pdf" || files.sample.size >= 15 * MB)) return setErr("La muestra debe ser un PDF de menos de 15 MB.");
    if (files.pdf && (files.pdf.type !== "application/pdf" || files.pdf.size >= 100 * MB)) return setErr("El libro completo debe ser un PDF de menos de 100 MB.");
    const hasFile = editing?.hasFile || !!files.pdf, hasCover = !!editing?.coverUrl || !!files.cover;
    if (f.active && !(hasFile && hasCover)) return setErr("Para publicar el libro necesitas subir la portada y el PDF completo.");
    try {
      if (!editing && (await getDoc(doc(db, "storeProducts", id))).exists()) return setErr("Ya existe un libro con esa dirección (slug).");
      let coverUrl = editing?.coverUrl ?? "", sampleUrl = editing?.sampleUrl ?? "";
      const pct = (what: string) => (p: number) => setBusy(`Subiendo ${what}… ${p}%`);
      if (files.cover) { await upload(`store/covers/${id}/cover`, files.cover, pct("portada")); coverUrl = (await getDownloadURL(ref(storage, `store/covers/${id}/cover`))) + `&v=${Date.now()}`; }
      if (files.sample) { await upload(`store/samples/${id}/sample.pdf`, files.sample, pct("muestra")); sampleUrl = (await getDownloadURL(ref(storage, `store/samples/${id}/sample.pdf`))) + `&v=${Date.now()}`; }
      if (files.pdf) await upload(`store/private/${id}/book.pdf`, files.pdf, pct("libro completo"));
      setBusy("Guardando…");
      await setDoc(doc(db, "storeProducts", id), { title: f.title.trim(), description: f.description.trim(), category: f.category, level: f.level, ageMin: n(f.ageMin), ageMax: n(f.ageMax), pages: n(f.pages), samplePages: n(f.samplePages),
        priceCents: pesosToCents(n(f.price)), badge: f.badge.trim(), featured: f.featured, active: f.active, coverUrl, sampleUrl, hasFile, updatedBy: auth.currentUser!.uid, updatedAt: serverTimestamp(), ...(editing ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
      clearProductsCache(); setOk("Libro guardado."); reset(); await load();
    } catch (x: any) { console.error(x); setErr(`No se pudo guardar (${x?.code ?? "error"}). Si el archivo es grande, revisa tu conexión e inténtalo de nuevo.`); } finally { setBusy(""); }
  }
  const edit = (p: Product) => { setEditing(p); setFiles({}); setOk(""); setErr(""); setFormKey(k => k + 1);
    setF({ title: p.title, slug: p.id, description: p.description, category: p.category, level: p.level, ageMin: String(p.ageMin), ageMax: String(p.ageMax), pages: String(p.pages), samplePages: String(p.samplePages), price: String(p.priceCents / 100), badge: p.badge, featured: p.featured, active: p.active });
    window.scrollTo({ top: 0, behavior: "smooth" }); };
  const toggle = async (p: Product) => { setErr(""); try { await updateDoc(doc(db, "storeProducts", p.id), { active: !p.active }); clearProductsCache(); await load(); } catch { setErr("No se pudo cambiar. Para publicar necesitas portada y PDF completo."); } };
  const remove = async (p: Product) => { if (!window.confirm(`¿Eliminar «${p.title}» y sus archivos? No se puede deshacer.`)) return;
    try { await deleteDoc(doc(db, "storeProducts", p.id)); for (const path of [`store/covers/${p.id}/cover`, `store/samples/${p.id}/sample.pdf`, `store/private/${p.id}/book.pdf`]) await deleteObject(ref(storage, path)).catch(() => {});
      clearProductsCache(); await load(); } catch { setErr("No se pudo eliminar."); } };
  const fileIn = (label: string, accept: string, key: keyof Files, have: boolean, hint: string) => (
    <label className="text-xs text-slate-500">{label} {have && !files[key] && <span className="font-semibold text-emerald-700">· ya cargado</span>}
      <input key={`${key}${formKey}`} className="input mt-1" type="file" accept={accept} onChange={e => setFiles({ ...files, [key]: e.target.files?.[0] })} /><span className="mt-1 block">{hint}</span></label>);
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold text-brand">Tienda en línea</h1>
        <div className="flex gap-2"><a className="btn-ghost" href="/tienda" target="_blank" rel="noopener noreferrer">Ver tienda</a><button className="btn-ghost" onClick={importSeeds} disabled={!!busy}>Importar libros iniciales</button></div></div>
      <form onSubmit={save} className="card grid gap-3 md:grid-cols-3">
        <h2 className="font-semibold text-brand md:col-span-3">{editing ? `Editar: ${editing.title}` : "Nuevo libro"}</h2>
        <input className="input md:col-span-2" placeholder="Título" maxLength={150} value={f.title} onChange={e => setF({ ...f, title: e.target.value, slug: editing ? f.slug : slugify(e.target.value.split("–")[0]) })} />
        <label className="text-xs text-slate-500">Dirección del libro (no se puede cambiar después)<input className="input mt-1" disabled={!!editing} value={f.slug} onChange={e => setF({ ...f, slug: slugify(e.target.value) })} placeholder="mi-libro" /></label>
        <textarea className="input md:col-span-3" rows={4} placeholder="Descripción" maxLength={1500} value={f.description} onChange={set("description")} />
        <label className="text-xs text-slate-500">Categoría<select className="input mt-1" value={f.category} onChange={set("category")}>{CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label className="text-xs text-slate-500">Nivel de inglés<select className="input mt-1" value={f.level} onChange={set("level")}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></label>
        <label className="text-xs text-slate-500">Precio en pesos (0 = gratis)<input className="input mt-1" type="number" min={0} step="0.01" value={f.price} onChange={set("price")} /></label>
        <label className="text-xs text-slate-500">Edad mínima<input className="input mt-1" type="number" min={0} value={f.ageMin} onChange={set("ageMin")} /></label>
        <label className="text-xs text-slate-500">Edad máxima<input className="input mt-1" type="number" min={0} value={f.ageMax} onChange={set("ageMax")} /></label>
        <label className="text-xs text-slate-500">Número de páginas<input className="input mt-1" type="number" min={1} value={f.pages} onChange={set("pages")} /></label>
        <label className="text-xs text-slate-500">Páginas de la muestra gratis<input className="input mt-1" type="number" min={0} value={f.samplePages} onChange={set("samplePages")} /></label>
        <label className="text-xs text-slate-500 md:col-span-2">Etiqueta opcional (ej. Paquete especial · 4 en 1)<input className="input mt-1" maxLength={40} value={f.badge} onChange={set("badge")} /></label>
        {fileIn("Portada (imagen vertical 600 × 800 px, menos de 2 MB)", "image/*", "cover", !!editing?.coverUrl, "Se muestra en la tienda.")}
        {fileIn("Muestra gratis (PDF con algunas páginas, menos de 15 MB)", "application/pdf", "sample", !!editing?.sampleUrl, "Es público: extrae solo las páginas de muestra.")}
        {fileIn("Libro completo (PDF, menos de 100 MB)", "application/pdf", "pdf", !!editing?.hasFile, "Privado: solo lo reciben quienes compren. Comprímelo antes de subirlo.")}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.featured} onChange={e => setF({ ...f, featured: e.target.checked })} />Destacado (aparece primero)</label>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={f.active} onChange={e => setF({ ...f, active: e.target.checked })} />Publicado en la tienda (requiere portada y PDF completo)</label>
        <div className="flex flex-wrap items-center gap-2 md:col-span-3"><button className="btn-primary" disabled={!!busy}>{busy || (editing ? "Guardar cambios" : "Guardar libro")}</button>{editing && <button type="button" className="btn" onClick={reset} disabled={!!busy}>Cancelar</button>}</div>
      </form>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead><tr><th className="p-3">Libro</th><th>Categoría</th><th>Precio</th><th>Estado</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={5}>Cargando…</td></tr>}
        {rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Aún no hay libros. Pulsa «Importar libros iniciales» o crea uno con el formulario.</td></tr>}
        {rows?.map(p => <tr key={p.id}><td className="p-3"><div className="flex items-center gap-3">{p.coverUrl ? <img src={p.coverUrl} alt="" className="h-12 w-9 rounded bg-mist object-contain" /> : <span className="grid h-12 w-9 place-items-center rounded bg-mist text-xs text-slate-400">—</span>}<span className="font-medium">{p.title}</span></div></td>
          <td>{catLabel(p.category)}</td><td>{p.priceCents === 0 ? "Gratis" : formatMXN(p.priceCents)}</td>
          <td><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{p.active ? "Publicado" : complete(p) ? "Oculto" : `Borrador · falta ${[!p.coverUrl && "portada", !p.hasFile && "PDF"].filter(Boolean).join(" y ")}`}</span></td>
          <td className="space-x-3 whitespace-nowrap pr-3 text-right"><button className="text-brand underline" onClick={() => edit(p)}>Editar</button><button className="text-brand underline" onClick={() => toggle(p)}>{p.active ? "Ocultar" : "Publicar"}</button><button className="text-red-700 underline" onClick={() => remove(p)}>Eliminar</button></td></tr>)}
      </tbody></table></div>
    </div>
  );
}
