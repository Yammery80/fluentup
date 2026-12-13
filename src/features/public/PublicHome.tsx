import { ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN } from "../../lib/money";
import Logo from "../../components/Logo";
import Icon from "../../components/Icon";
import { useSettings } from "../settings/useSettings";
import { useSite } from "./siteData";
import { coverSrc, cleanWa } from "../settings/bookUtils";
import { Ad, isLive, timeLabel } from "../settings/adUtils";

const INTERESTS: Record<string, string> = {
  "Clases de inglés": "Hola, estoy interesado en las clases de inglés.", "Clases de computación": "Hola, estoy interesado en las clases de computación.",
  "Precios": "Hola, me gustaría conocer los precios.", "Horarios": "Hola, me gustaría conocer los horarios.",
  "Inscripciones": "Hola, quiero información sobre inscripciones.", "Información general": "Hola, quiero información general sobre la academia.",
};
interface Book { id: string; title: string; author: string; description: string; priceCents: number; coverUrl?: string; linkUrl?: string; whatsapp?: string; buyUrl?: string }
interface Pub { id: string; name: string; durationMonths: number; active: boolean; weeklyCents: { S: number; F: number } }
const NAVL: [string, string][] = [["novedades", "Novedades"], ["nosotros", "Nosotros"], ["ingles", "Inglés"], ["computacion", "Computación"], ["beneficios", "Beneficios"], ["costos", "Costos"], ["libros", "Libros"], ["faq", "Preguntas"], ["contacto", "Contacto"]];
const MONTH = [["Semana 1", "Clase normal"], ["Semana 2", "Clase normal"], ["Semana 3", "Clase cultural"], ["Semana 4", "Evaluación"]];
const BENEFIT_ICONS = ["users", "file", "clipboard", "laptop"];

// Cada foto vive en /public/img/<nombre>.jpg. Si el archivo aún no existe, se muestra el logo sobre fondo azul.
function Photo({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  const [ok, setOk] = useState(true); const s = useSettings();
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-brand to-brand-light ${className}`}>
      {s.logoUrl && <img src={s.logoUrl} alt="" className="absolute left-1/2 top-1/2 h-1/3 w-auto -translate-x-1/2 -translate-y-1/2 rounded-full opacity-30" />}
      {ok && <img src={src} alt={alt} loading="lazy" onError={() => setOk(false)} className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
}
const Head = ({ title, intro, light = false }: { title: string; intro?: string; light?: boolean }) => (
  <div className="mb-10 max-w-2xl">
    <h2 className={`font-display text-3xl font-semibold tracking-tight md:text-4xl ${light ? "!text-white" : ""}`}>{title}</h2>
    {intro && <p className={`mt-3 text-lg leading-relaxed ${light ? "text-white/75" : "text-slate-600"}`}>{intro}</p>}
  </div>
);
const Section = ({ id, className = "", children }: { id: string; className?: string; children: ReactNode }) => <section id={id} className={`px-4 py-16 md:py-24 ${className}`}><div className="mx-auto max-w-6xl">{children}</div></section>;
const courseIcon = (n: string) => { const l = n.toLowerCase(); return l.includes("word") ? "file" : l.includes("excel") ? "table" : l.includes("powerpoint") ? "slides" : l.includes("inteligencia") ? "sparkle" : l.includes("seguridad") ? "shield" : l.includes("herramientas") ? "globe" : "laptop"; };

export default function PublicHome() {
  const s = useSettings(), site = useSite(); const [pick, setPick] = useState("Información general"); const [progs, setProgs] = useState<Pub[] | null>(null); const [menu, setMenu] = useState(false); const [books, setBooks] = useState<Book[]>([]); const [ads, setAds] = useState<Ad[]>([]);
  const nav = NAVL.filter(([id]) => (id !== "libros" || books.length > 0) && (id !== "novedades" || ads.length > 0));
  useEffect(() => { getDocs(query(collection(db, "programs"), where("published", "==", true))).then(x => setProgs(x.docs.map(d => ({ ...d.data(), id: d.id }) as Pub).filter(p => p.active))).catch(() => setProgs([])); }, []);
  useEffect(() => { getDocs(query(collection(db, "books"), where("available", "==", true))).then(x => setBooks(x.docs.map(d => ({ ...d.data(), id: d.id }) as Book).sort((a, b) => a.title.localeCompare(b.title)))).catch(() => setBooks([])); }, []);
  // Solo se muestran los anuncios activos que están dentro de su periodo (o son permanentes). Sin anuncios vigentes no se dibuja nada.
  useEffect(() => { getDocs(query(collection(db, "siteAds"), where("active", "==", true))).then(x => setAds(x.docs.map(d => ({ ...d.data(), id: d.id }) as Ad).filter(isLive).sort((a, b) => (b.startDate || "").localeCompare(a.startDate || "")))).catch(() => setAds([])); }, []);
  const wa = (text: string) => `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(text)}`; // el número viene de Firestore: si cambia, el enlace cambia solo
  const contact = [[ "pin", s.address ], [ "clock", s.hours && "Horario: " + s.hours ], [ "phone", s.phone && "Tel. " + s.phone ], [ "mail", s.email ]].filter(([, t]) => t) as [string, string][];
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-brand-dark/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3"><a href="#inicio"><Logo /></a>
          <nav className="hidden items-center gap-6 text-sm text-white/80 xl:flex" aria-label="Secciones">{nav.map(([id, l]) => <a key={id} href={`#${id}`} className="whitespace-nowrap transition hover:text-gold">{l}</a>)}<Link to="/tienda" className="whitespace-nowrap font-semibold text-gold">Tienda</Link></nav>
          <div className="flex items-center gap-2"><Link to="/login" className="btn-gold whitespace-nowrap">Iniciar sesión</Link>
            <button className="rounded-xl p-2.5 text-white ring-1 ring-white/20 xl:hidden" onClick={() => setMenu(!menu)} aria-label="Menú" aria-expanded={menu}><Icon name={menu ? "x" : "menu"} /></button></div></div>
        {menu && <nav className="grid gap-1 border-t border-white/10 px-4 pb-4 pt-2 text-white xl:hidden">{nav.map(([id, l]) => <a key={id} href={`#${id}`} onClick={() => setMenu(false)} className="rounded-lg px-3 py-2.5 hover:bg-white/10">{l}</a>)}<Link to="/tienda" onClick={() => setMenu(false)} className="rounded-lg px-3 py-2.5 font-semibold text-gold hover:bg-white/10">Tienda</Link></nav>}
      </header>

      <section id="inicio" className="relative overflow-hidden rounded-b-[2.5rem] bg-brand px-4 pb-20 pt-14 text-white md:rounded-b-[4rem] md:pb-28 md:pt-20">
        <div className="pointer-events-none absolute -right-40 -top-40 h-[32rem] w-[32rem] rounded-full bg-gold/20 blur-3xl" /><div className="pointer-events-none absolute -bottom-48 -left-32 h-[30rem] w-[30rem] rounded-full bg-brand-light blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-14 lg:grid-cols-[1.15fr_.85fr]">
          <div><h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight !text-white md:text-6xl">{site.heroTitle}</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/80">{site.heroSubtitle}</p>
            <div className="mt-9 flex flex-wrap gap-3"><a href={wa(INTERESTS["Información general"])} target="_blank" rel="noopener noreferrer" className="btn-gold px-6 py-3.5 text-base"><Icon name="chat" className="h-5 w-5" />Pedir información</a>
              <a href="#ingles" className="btn px-6 py-3.5 text-base text-white ring-1 ring-inset ring-white/30 hover:bg-white/10">Ver cursos</a></div></div>
          <div className="relative mx-auto w-full max-w-sm lg:max-w-none">
            <div className="absolute -inset-3 rounded-t-[11rem] rounded-b-[2rem] border border-gold/60" />
            <Photo src="/img/hero.jpg" alt="Alumnos de Fluent Up Academy en clase" className="aspect-[4/5] rounded-t-[10rem] rounded-b-3xl shadow-lift" />
            <div className="absolute -bottom-6 -left-3 flex items-center gap-3 rounded-2xl bg-white p-4 text-brand shadow-lift sm:-left-8"><span className="grid h-11 w-11 place-items-center rounded-xl bg-gold-soft text-gold-deep"><Icon name="calendar" /></span>
              <span className="leading-tight"><span className="block text-xs text-slate-500">Inglés</span><span className="block text-sm font-semibold">{site.englishPoints[0]}</span></span></div>
          </div>
        </div>
      </section>

      {ads.length > 0 && (() => { const feat = ads.filter(a => a.kind === "permanente"), temp = ads.filter(a => a.kind === "periodo"); return (
        <section id="novedades" className={`relative z-10 px-4 ${feat.length ? "-mt-14 pb-4 md:-mt-20" : "pt-14"}`}><div className="mx-auto max-w-6xl space-y-10">
          {feat.map((a, i) => <article key={a.id} className="grid overflow-hidden rounded-3xl bg-white shadow-lift ring-1 ring-slate-200/70 md:grid-cols-2">
            <Photo src={coverSrc(a.imageUrl) || "/img/anuncio.jpg"} alt={a.title} className={`min-h-56 md:min-h-[22rem] ${i % 2 ? "md:order-last" : ""}`} />
            <div className="flex flex-col justify-center p-8 md:p-12">{a.badge && <span className="mb-4 w-fit rounded-full bg-gold-soft px-3 py-1 text-xs font-semibold text-gold-deep">{a.badge}</span>}
              <h2 className="font-display text-2xl font-semibold md:text-4xl">{a.title}</h2>{a.description && <p className="mt-4 whitespace-pre-line leading-relaxed text-slate-600">{a.description}</p>}
              {a.linkUrl && <a className="btn-gold mt-7 w-fit px-6 py-3" href={a.linkUrl} target="_blank" rel="noopener noreferrer">{a.linkLabel || "Conocer más"}<Icon name="arrow" className="h-4 w-4" /></a>}</div></article>)}
          {temp.length > 0 && <div><h2 className="mb-5 font-display text-2xl font-semibold md:text-3xl">Novedades y promociones</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{temp.map(a => <article key={a.id} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200/70">
              <Photo src={coverSrc(a.imageUrl) || "/img/anuncio.jpg"} alt={a.title} className="aspect-video w-full" />
              <div className="flex flex-1 flex-col p-6"><div className="flex flex-wrap gap-2">{a.badge && <span className="rounded-full bg-gold-soft px-3 py-1 text-xs font-semibold text-gold-deep">{a.badge}</span>}<span className="rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand">{timeLabel(a)}</span></div>
                <h3 className="mt-3 text-lg font-semibold">{a.title}</h3>{a.description && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">{a.description}</p>}
                {a.linkUrl && <div className="mt-auto pt-5"><a className="btn-ghost w-full" href={a.linkUrl} target="_blank" rel="noopener noreferrer">{a.linkLabel || "Conocer más"}</a></div>}</div></article>)}</div></div>}
        </div></section>); })()}

      <Section id="nosotros"><div className="grid items-center gap-12 lg:grid-cols-2">
        <Photo src="/img/nosotros.jpg" alt="Maestra y alumnos en la academia" className="aspect-[4/3] rounded-3xl shadow-card" />
        <div><h2 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">Nosotros</h2><p className="mt-5 max-w-xl whitespace-pre-line text-lg leading-relaxed text-slate-600">{site.about}</p></div></div></Section>

      <Section id="ingles" className="bg-mist"><Head title="Cursos de inglés" intro={site.englishIntro} />
        <div className="grid items-center gap-12 lg:grid-cols-[.9fr_1.1fr]">
          <Photo src="/img/ingles.jpg" alt="Clase de inglés" className="aspect-[4/3] rounded-3xl shadow-card" />
          <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">{site.englishPoints.map(p => <li key={p} className="flex items-start gap-3"><span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold text-brand-dark"><Icon name="check" className="h-3.5 w-3.5" /></span><span className="text-slate-700">{p}</span></li>)}</ul></div>
        <div className="mt-16"><h3 className="mb-6 font-display text-xl font-semibold">Así es cada mes</h3>
          <ol className="grid gap-4 sm:grid-cols-4">{MONTH.map(([w, t], i) => <li key={w} className={`rounded-2xl p-5 ${i === 3 ? "bg-brand text-white" : i === 2 ? "bg-gold-soft text-brand" : "bg-white text-brand shadow-card ring-1 ring-slate-200/70"}`}>
            <div className={`text-sm ${i === 3 ? "text-gold" : "text-slate-500"}`}>{w}</div><div className="mt-1 text-lg font-semibold">{t}</div></li>)}</ol></div></Section>

      <Section id="computacion"><div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr]">
        <div><Head title="Cursos de computación" intro={site.computingIntro} /><Photo src="/img/computacion.jpg" alt="Clase de computación" className="aspect-[4/3] rounded-3xl shadow-card" /></div>
        <ul className="divide-y divide-slate-200 self-center">{site.computingCourses.map(c => <li key={c.name} className="flex items-center gap-4 py-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand"><Icon name={courseIcon(c.name)} /></span>
          <div><div className="font-semibold text-brand">{c.name}</div><div className="text-sm text-slate-600">{c.text}</div></div></li>)}</ul></div></Section>

      <Section id="beneficios" className="bg-brand text-white"><Head light title="Por qué elegirnos" />
        <div className="grid gap-px overflow-hidden rounded-3xl bg-white/10 sm:grid-cols-2 lg:grid-cols-4">{site.benefits.map((b, i) => <div key={b.title} className="bg-brand p-7">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-gold text-brand-dark"><Icon name={BENEFIT_ICONS[i % 4]} /></span>
          <h3 className="mt-5 text-lg font-semibold !text-white">{b.title}</h3><p className="mt-2 text-sm leading-relaxed text-white/70">{b.text}</p></div>)}</div></Section>

      <Section id="costos"><Head title="Modalidades y costos" intro={progs && progs.length > 0 ? "Clases de 1 hora. Tú eliges cuántas por semana." : site.pricingNote} />
        {progs === null ? <p className="text-slate-500">Cargando…</p> : progs.length > 0 && <>
          <div className="grid gap-5 md:grid-cols-2">{progs.map(p => (["S", "F"] as const).map(m => <div key={p.id + m} className="rounded-2xl border-t-4 border-gold bg-white p-7 shadow-card ring-1 ring-slate-200/70">
            <div className="text-sm text-slate-500">{p.name} · {p.durationMonths} meses</div><div className="mt-1 text-xl font-semibold text-brand">{m === "S" ? "Entre semana" : "Fin de semana"}</div>
            <div className="mt-5 font-display text-4xl font-semibold text-brand">{formatMXN(p.weeklyCents[m] / 2)}<span className="font-sans text-base font-normal text-slate-500"> / clase</span></div></div>))}</div>
          <p className="mt-5 text-sm text-slate-600">{site.pricingNote}</p></>}</Section>

      {books.length > 0 && <Section id="libros" className="bg-mist"><Head title="Libros" intro="Libros disponibles en la academia." />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{books.map(b => { const pay = !!b.buyUrl && b.priceCents > 0; return <div key={b.id} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-slate-200/70"><div className="relative aspect-[4/5] w-full overflow-hidden bg-mist">{b.coverUrl ? <img src={coverSrc(b.coverUrl)} alt={`Portada de ${b.title}`} loading="lazy" className="absolute inset-0 h-full w-full object-contain p-4" /> : <span className="absolute left-1/2 top-1/2 grid h-16 w-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-2xl bg-brand-tint text-brand"><Icon name="book" className="h-8 w-8" /></span>}</div><div className="flex flex-1 flex-col p-6">
          <b className="text-brand">{b.title}</b>{b.author && <div className="text-xs text-slate-500">{b.author}</div>}{b.description && <p className="mt-2 text-sm text-slate-600">{b.description}</p>}
          <div className="mt-auto pt-5"><div className="text-2xl font-semibold text-brand">{b.priceCents === 0 ? "Gratis" : formatMXN(b.priceCents)}</div><div className="mt-3 grid gap-2">{pay && <a className="btn-gold w-full" href={b.buyUrl} target="_blank" rel="noopener noreferrer">Comprar</a>}<a className={pay ? "btn-ghost w-full" : "btn-gold w-full"} href={`https://wa.me/${cleanWa(b.whatsapp ?? "") || s.whatsapp}?text=${encodeURIComponent(`Hola, quiero el libro «${b.title}» (${formatMXN(b.priceCents)}).`)}`} target="_blank" rel="noopener noreferrer">{pay ? "Preguntar por WhatsApp" : "Lo quiero"}</a>{b.linkUrl && <a className="btn-ghost w-full" href={b.linkUrl} target="_blank" rel="noopener noreferrer">Ver libro</a>}</div></div></div></div>; })}</div>
        {(s.bankClabe || s.paypalLink) && <div className="mt-6 space-y-1 rounded-2xl bg-white p-6 text-sm shadow-card ring-1 ring-slate-200/70"><h3 className="font-semibold">Formas de pago</h3>
          {s.bankClabe && <p>Transferencia {s.bankName || "bancaria"}: <b>{s.bankHolder}</b> · CLABE o tarjeta <b>{s.bankClabe}</b></p>}{s.paypalLink && <p>PayPal: <a className="text-brand underline" href={s.paypalLink} target="_blank" rel="noopener noreferrer">{s.paypalLink}</a></p>}
          <p className="text-slate-500">Después de pagar, envíanos tu comprobante por WhatsApp.</p></div>}</Section>}

      <Section id="faq"><div className="grid gap-12 lg:grid-cols-[.7fr_1.3fr]"><Head title="Preguntas frecuentes" />
        <div className="divide-y divide-slate-200 border-y border-slate-200">{site.faq.map(f => <details key={f.q} className="group py-5"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-brand [&::-webkit-details-marker]:hidden">{f.q}
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-tint transition group-open:rotate-45"><Icon name="plus" className="h-4 w-4" /></span></summary><p className="mt-3 max-w-2xl leading-relaxed text-slate-600">{f.a}</p></details>)}</div></div></Section>

      <section id="contacto" className="px-4 pb-16 md:pb-24"><div className="mx-auto grid max-w-6xl gap-10 overflow-hidden rounded-[2rem] bg-brand p-8 text-white md:p-14 lg:grid-cols-2">
        <div><h2 className="font-display text-3xl font-semibold !text-white md:text-4xl">Hablemos</h2><p className="mt-3 text-white/75">Escríbenos y te ayudamos a elegir el horario y el curso.</p>
          <ul className="mt-8 space-y-4">{contact.map(([i, t]) => <li key={t} className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-gold"><Icon name={i} className="h-5 w-5" /></span><span className="pt-2 text-white/90">{t}</span></li>)}</ul></div>
        <div className="space-y-4 self-center rounded-2xl bg-white p-6 text-slate-700 md:p-8"><h3 className="text-lg font-semibold">Estoy interesado en…</h3>
          <select className="input" value={pick} onChange={e => setPick(e.target.value)} aria-label="Estoy interesado en">{Object.keys(INTERESTS).map(k => <option key={k}>{k}</option>)}</select>
          <a className="btn-gold w-full py-3.5" href={wa(INTERESTS[pick])} target="_blank" rel="noopener noreferrer"><Icon name="chat" className="h-5 w-5" />Escribir por WhatsApp</a></div></div></section>

      <footer className="bg-brand-dark px-4 py-8 text-sm text-white/70"><div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4"><Logo /><span>© {new Date().getFullYear()} {s.academyName}</span><Link to="/login" className="hover:text-gold">Iniciar sesión</Link></div></footer>
    </div>
  );
}
