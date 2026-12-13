import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Icon from "../../components/Icon";
import StoreLayout from "./StoreLayout";
import { Cover, ProductCard, priceLabel } from "./StorePage";
import Checkout from "./Checkout";
import { Product, ageText, catLabel, fetchActiveProducts } from "./storeData";

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>(); const [all, setAll] = useState<Product[] | null>(null); const [failed, setFailed] = useState(false);
  useEffect(() => { fetchActiveProducts().then(setAll).catch(() => { setFailed(true); setAll([]); }); }, []);
  const p = all?.find(x => x.id === slug);
  // Título, descripción y datos estructurados de producto para buscadores (se actualizan al cambiar de libro).
  useEffect(() => {
    if (!p) return; document.title = `${p.title} | Fluent Up Academy`;
    let m = document.querySelector('meta[name="description"]') as HTMLMetaElement | null; if (!m) { m = document.createElement("meta"); m.name = "description"; document.head.appendChild(m); }
    m.content = p.description.slice(0, 155);
    const s = document.createElement("script"); s.type = "application/ld+json"; s.id = "ld-product";
    s.text = JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: p.title, description: p.description, image: p.coverUrl, category: catLabel(p.category),
      offers: { "@type": "Offer", priceCurrency: "MXN", price: (p.priceCents / 100).toFixed(2), availability: "https://schema.org/InStock", url: window.location.href } });
    document.head.appendChild(s); return () => { s.remove(); };
  }, [p]);
  const related = (all ?? []).filter(x => p && x.id !== p.id && x.category === p.category).slice(0, 4);
  return (
    <StoreLayout>
      <div className="mx-auto max-w-6xl px-4 py-8 md:py-12">
        <Link to="/tienda" className="inline-flex items-center gap-2 text-sm font-medium text-brand hover:underline"><Icon name="arrow" className="h-4 w-4 rotate-180" />Volver a la tienda</Link>
        {all === null && <p className="mt-10 text-slate-500">Cargando…</p>}
        {all && !p && <div className="mt-10 text-center"><p className="text-slate-600">{failed ? "No pudimos cargar el libro. Intenta de nuevo en unos minutos." : "Este libro no está disponible."}</p><Link to="/tienda" className="btn-gold mt-4">Ver todos los libros</Link></div>}
        {p && <>
          <div className="mt-6 grid gap-8 md:grid-cols-[.8fr_1.2fr] md:gap-12">
            <div className="relative mx-auto w-full max-w-sm md:max-w-none"><Cover p={p} className="aspect-[3/4] w-full rounded-3xl shadow-lift" />{p.badge && <span className="absolute left-4 top-4 rounded-full bg-gold px-3 py-1 text-xs font-semibold text-brand-dark shadow">{p.badge}</span>}</div>
            <div>
              <div className="text-sm font-medium text-slate-500">{catLabel(p.category)}</div>
              <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight md:text-4xl">{p.title}</h1>
              <div className="mt-4 flex flex-wrap gap-2 text-sm text-slate-700"><span className="rounded-full bg-brand-tint px-3 py-1">Nivel {p.level}</span><span className="rounded-full bg-brand-tint px-3 py-1">{ageText(p)}</span><span className="rounded-full bg-brand-tint px-3 py-1">{p.pages} páginas</span></div>
              <p className="mt-6 whitespace-pre-line text-lg leading-relaxed text-slate-600">{p.description}</p>
              <div className="card mt-8"><div className="text-3xl font-bold text-brand">{priceLabel(p)}</div>
                {p.priceCents > 0 ? <Checkout p={p} /> : <><button className="btn-gold mt-4 w-full py-3.5 text-base" disabled>Obtener gratis</button><p className="mt-3 text-sm text-slate-500">La descarga gratuita estará disponible muy pronto.</p></>}
                {p.sampleUrl && <a href={p.sampleUrl} target="_blank" rel="noopener noreferrer" className="btn-ghost mt-3 w-full">Ver muestra gratis{p.samplePages ? ` (${p.samplePages} páginas)` : ""}</a>}
                <ul className="mt-5 space-y-2 text-sm text-slate-600">{["Libro digital en PDF, listo para imprimir", "Hasta 5 descargas por compra", "Uso personal y educativo"].map(t => <li key={t} className="flex items-start gap-2"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-gold text-brand-dark"><Icon name="check" className="h-3 w-3" /></span>{t}</li>)}</ul></div>
            </div>
          </div>
          {related.length > 0 && <div className="mt-14"><h2 className="mb-5 font-display text-2xl font-semibold">También te puede gustar</h2><div className="grid grid-cols-2 gap-4 md:grid-cols-4">{related.map(r => <ProductCard key={r.id} p={r} />)}</div></div>}
        </>}
      </div>
    </StoreLayout>
  );
}
