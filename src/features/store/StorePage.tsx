import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatMXN } from "../../lib/money";
import Icon from "../../components/Icon";
import StoreLayout from "./StoreLayout";
import { CATEGORIES, LEVELS, Product, ageText, catLabel, fetchActiveProducts, levelMatches } from "./storeData";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const priceLabel = (p: Product) => p.priceCents === 0 ? "Gratis" : formatMXN(p.priceCents);
export function Cover({ p, className = "" }: { p: Product; className?: string }) {
  return <div className={`relative overflow-hidden bg-brand-tint ${className}`}>{p.coverUrl ? <img src={p.coverUrl} alt={`Portada de ${p.title}`} loading="lazy" className="absolute inset-0 h-full w-full object-contain p-3" />
    : <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-brand/40"><Icon name="book" className="h-14 w-14" /></span>}</div>;
}
export function ProductCard({ p }: { p: Product }) {
  return (
    <Link to={`/tienda/${p.id}`} className="group flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200/70 transition hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative"><Cover p={p} className="aspect-[3/4] w-full" />{p.badge && <span className="absolute left-3 top-3 rounded-full bg-gold px-3 py-1 text-xs font-semibold text-brand-dark shadow">{p.badge}</span>}</div>
      <div className="flex flex-1 flex-col p-5"><div className="text-xs font-medium text-slate-500">{catLabel(p.category)}</div>
        <h2 className="mt-1 line-clamp-2 text-base font-semibold text-brand group-hover:underline">{p.title}</h2>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-slate-600"><span className="rounded-full bg-brand-tint px-2.5 py-1">{p.level}</span><span className="rounded-full bg-brand-tint px-2.5 py-1">{ageText(p)}</span><span className="rounded-full bg-brand-tint px-2.5 py-1">{p.pages} págs.</span></div>
        <div className="mt-auto pt-4 text-xl font-bold text-brand">{priceLabel(p)}</div></div>
    </Link>);
}

export default function StorePage() {
  const [items, setItems] = useState<Product[] | null>(null); const [failed, setFailed] = useState(false);
  const [q, setQ] = useState(""), [cat, setCat] = useState(""), [lvl, setLvl] = useState(""), [age, setAge] = useState(""), [price, setPrice] = useState(""), [sort, setSort] = useState("feat");
  useEffect(() => { document.title = "Tienda de libros de inglés para niños | Fluent Up Academy"; fetchActiveProducts().then(setItems).catch(() => { setFailed(true); setItems([]); }); }, []);
  const list = useMemo(() => {
    const n = norm(q.trim()), a = Number(age);
    const okPrice = (p: Product) => !price || (price === "free" ? p.priceCents === 0 : price === "u50" ? p.priceCents > 0 && p.priceCents <= 5000 : price === "m100" ? p.priceCents > 5000 && p.priceCents <= 10000 : p.priceCents > 10000);
    const r = (items ?? []).filter(p => (!n || norm(p.title + " " + p.description).includes(n)) && (!cat || p.category === cat) && (!lvl || levelMatches(p.level, lvl)) && (!age || (p.ageMin <= a && a <= p.ageMax)) && okPrice(p));
    return r.sort((x, y) => sort === "asc" ? x.priceCents - y.priceCents : sort === "desc" ? y.priceCents - x.priceCents : Number(y.featured) - Number(x.featured) || x.title.localeCompare(y.title));
  }, [items, q, cat, lvl, age, price, sort]);
  const filtered = !!(q || cat || lvl || age || price);
  return (
    <StoreLayout>
      <section className="relative overflow-hidden bg-brand px-4 py-14 text-white md:py-20"><div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-gold/20 blur-3xl" />
        <div className="relative mx-auto max-w-6xl"><h1 className="font-display text-4xl font-semibold tracking-tight !text-white md:text-5xl">Tienda Fluent Up</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/80">Libros digitales en PDF para aprender inglés jugando: colorea, traza, recorta y practica desde casa. Descarga e imprime cuando quieras.</p></div></section>
      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input className="input sm:col-span-2" type="search" placeholder="Buscar libro…" aria-label="Buscar" value={q} onChange={e => setQ(e.target.value)} />
          <select className="input" aria-label="Categoría" value={cat} onChange={e => setCat(e.target.value)}><option value="">Categoría</option>{CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          <select className="input" aria-label="Nivel" value={lvl} onChange={e => setLvl(e.target.value)}><option value="">Nivel</option>{LEVELS.filter(l => !l.includes(" a ")).map(l => <option key={l}>{l}</option>)}</select>
          <select className="input" aria-label="Edad" value={age} onChange={e => setAge(e.target.value)}><option value="">Edad</option>{Array.from({ length: 12 }, (_, i) => i + 3).map(n => <option key={n} value={n}>{n} años</option>)}</select>
          <select className="input" aria-label="Precio" value={price} onChange={e => setPrice(e.target.value)}><option value="">Precio</option><option value="free">Gratis</option><option value="u50">Hasta $50</option><option value="m100">$51 a $100</option><option value="o100">Más de $100</option></select>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600"><span>{items ? `${list.length} ${list.length === 1 ? "libro" : "libros"}` : "Cargando…"}</span>
          <div className="flex items-center gap-3">{filtered && <button className="font-semibold text-brand hover:underline" onClick={() => { setQ(""); setCat(""); setLvl(""); setAge(""); setPrice(""); }}>Quitar filtros</button>}
            <select className="input !w-auto" aria-label="Ordenar" value={sort} onChange={e => setSort(e.target.value)}><option value="feat">Destacados</option><option value="asc">Precio: menor a mayor</option><option value="desc">Precio: mayor a menor</option></select></div></div>
        {failed && <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">No pudimos cargar el catálogo. Intenta de nuevo en unos minutos.</p>}
        {items && !failed && list.length === 0 && <p className="mt-10 text-center text-slate-500">{filtered ? "No encontramos libros con esos filtros." : "Muy pronto habrá libros disponibles."}</p>}
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-6">{list.map(p => <ProductCard key={p.id} p={p} />)}</div>
      </section>
    </StoreLayout>
  );
}
