import { FormEvent, useEffect, useState } from "react";
import { addDoc, collection, deleteDoc, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db, auth } from "../../lib/firebase";
import { formatMXN, pesosToCents } from "../../lib/money";
import { list } from "../academic/data";
import { coverSrc, cleanWa, isHttps } from "./bookUtils";

interface Book { id: string; title: string; author: string; description: string; priceCents: number; available: boolean; coverUrl?: string; linkUrl?: string; whatsapp?: string; buyUrl?: string }
const empty = { title: "", author: "", description: "", price: "", cover: "", link: "", wa: "", buy: "" };

// Catálogo de libros de la academia (solo el administrador). Los disponibles aparecen en la página pública.
export default function BooksPage() {
  const [rows, setRows] = useState<Book[] | null>(null); const [f, setF] = useState(empty); const [editing, setEditing] = useState<string | null>(null);
  const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = () => list<Book>("books").then(x => setRows(x.sort((a, b) => a.title.localeCompare(b.title)))).catch(() => { setErr("No se pudo cargar el catálogo."); setRows([]); });
  useEffect(() => { load(); }, []);
  async function save(e: FormEvent) {
    e.preventDefault(); setErr(""); setOk(""); const price = Number(f.price);
    if (f.title.trim().length < 2) return setErr("Escribe el título del libro."); if (!(price >= 0) || f.price === "") return setErr("Escribe el precio en pesos (0 si es gratis).");
    const cover = f.cover.trim(), link = f.link.trim(), buy = f.buy.trim(), wa = cleanWa(f.wa);
    if (cover && !isHttps(cover)) return setErr("El enlace de la portada debe empezar con https://");
    if (link && !isHttps(link)) return setErr("El enlace del libro debe empezar con https://");
    if (buy && !isHttps(buy)) return setErr("El enlace de compra debe empezar con https://");
    if (f.wa.trim() && (wa.length < 10 || wa.length > 15)) return setErr("El WhatsApp debe incluir lada de país y número, por ejemplo 522471228570.");
    const data = { coverUrl: cover, linkUrl: link, buyUrl: buy, whatsapp: wa, title: f.title.trim(), author: f.author.trim(), description: f.description.trim(), priceCents: pesosToCents(price), updatedBy: auth.currentUser!.uid, updatedAt: serverTimestamp() };
    setBusy(true);
    try {
      if (editing) await updateDoc(doc(db, "books", editing), data); else await addDoc(collection(db, "books"), { ...data, available: true, createdAt: serverTimestamp() });
      setF(empty); setEditing(null); setOk("Libro guardado."); await load();
    } catch (x: any) { console.error(x); setErr(`No se pudo guardar (${x?.code ?? "error"}). Revisa que el título y la descripción no sean demasiado largos.`); } finally { setBusy(false); }
  }
  const toggle = async (b: Book) => { try { await updateDoc(doc(db, "books", b.id), { available: !b.available }); await load(); } catch { setErr("No se pudo cambiar la disponibilidad."); } };
  const remove = async (b: Book) => { if (!window.confirm(`¿Eliminar «${b.title}» del catálogo?`)) return; try { await deleteDoc(doc(db, "books", b.id)); await load(); } catch { setErr("No se pudo eliminar."); } };
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Libros de la academia</h1>
      <form onSubmit={save} className="card grid gap-3 md:grid-cols-3">
        <input className="input" placeholder="Título" value={f.title} maxLength={120} onChange={e => setF({ ...f, title: e.target.value })} />
        <input className="input" placeholder="Autor (opcional)" value={f.author} maxLength={80} onChange={e => setF({ ...f, author: e.target.value })} />
        <input className="input" type="number" step="0.01" min="0" placeholder="Precio en pesos" value={f.price} onChange={e => setF({ ...f, price: e.target.value })} />
        <textarea className="input md:col-span-3" rows={2} placeholder="Descripción (opcional)" value={f.description} maxLength={500} onChange={e => setF({ ...f, description: e.target.value })} />
        <label className="text-xs text-slate-500 md:col-span-2">Portada (enlace a la imagen, opcional)<input className="input mt-1" type="url" placeholder="https://…" maxLength={500} value={f.cover} onChange={e => setF({ ...f, cover: e.target.value })} /></label>
        <div className="row-span-2 grid h-28 place-items-center overflow-hidden rounded-xl bg-mist text-xs text-slate-400 md:col-start-3 md:row-start-5">{f.cover.trim() ? <img src={coverSrc(f.cover.trim())} alt="Vista previa de la portada" className="h-full w-full object-contain p-1" /> : "Vista previa"}</div>
        <label className="text-xs text-slate-500 md:col-span-2">Enlace del libro (opcional; se abre con el botón «Ver libro»)<input className="input mt-1" type="url" placeholder="https://…" maxLength={500} value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></label>
        <label className="text-xs text-slate-500 md:col-span-2">WhatsApp que recibe los pedidos de este libro (con lada de país; si lo dejas vacío se usa el de la academia)<input className="input mt-1" inputMode="tel" placeholder="522471228570" maxLength={20} value={f.wa} onChange={e => setF({ ...f, wa: e.target.value })} /></label>
        <label className="text-xs text-slate-500 md:col-span-3">Enlace de compra (tu página de pago; el botón «Comprar» solo aparece si el libro tiene precio mayor a $0)<input className="input mt-1" type="url" placeholder="https://…" maxLength={500} value={f.buy} onChange={e => setF({ ...f, buy: e.target.value })} /></label>
        <p className="text-xs text-amber-700 md:col-span-3">El enlace del libro es visible para cualquiera que entre a la página. Si el libro es de pago, no pegues aquí el archivo completo.</p>
        <div className="flex gap-2 md:col-span-3"><button className="btn-primary" disabled={busy}>{editing ? "Guardar cambios" : "Agregar libro"}</button>{editing && <button type="button" className="btn" onClick={() => { setEditing(null); setF(empty); }}>Cancelar</button>}</div>
        <p className="text-xs text-slate-500 md:col-span-3">Los libros marcados como disponibles se muestran en la página pública con su precio. Los datos de pago (BBVA y PayPal) se capturan en Configuración.</p></form>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Título</th><th>Autor</th><th>Precio</th><th>En el sitio</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={5}>Cargando…</td></tr>}{rows?.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={5}>Aún no hay libros. Agrega el primero con el formulario de arriba.</td></tr>}
        {rows?.map(b => <tr key={b.id} className="border-t"><td className="p-3"><div className="flex items-center gap-3">{b.coverUrl && <img src={coverSrc(b.coverUrl)} alt="" className="h-12 w-9 rounded bg-mist object-contain" />}<span>{b.title}</span></div></td><td>{b.author || "—"}</td><td>{formatMXN(b.priceCents)}</td><td>{b.available ? "Disponible" : "Oculto"}</td>
          <td className="space-x-3 whitespace-nowrap pr-3 text-right"><button className="text-brand underline" onClick={() => { setEditing(b.id); setF({ title: b.title, author: b.author, description: b.description, price: String(b.priceCents / 100), cover: b.coverUrl ?? "", link: b.linkUrl ?? "", wa: b.whatsapp ?? "", buy: b.buyUrl ?? "" }); }}>Editar</button>
            <button className="text-brand underline" onClick={() => toggle(b)}>{b.available ? "Ocultar" : "Mostrar"}</button><button className="text-red-700 underline" onClick={() => remove(b)}>Eliminar</button></td></tr>)}</tbody></table></div></div>
  );
}
