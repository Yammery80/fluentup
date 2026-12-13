import { useEffect, useRef, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN } from "../../lib/money";
import { bookBalanceFn, cancelBookFn, errText, requestBookFn } from "../../lib/api";
import { bookSplit } from "../../lib/calc";
import { useAuth } from "../auth/AuthContext";
import { Student, list } from "../academic/data";
import { useSettings } from "./useSettings";
import { BookOrder, ORDER_STATUS } from "./bookData";
import { coverSrc } from "./bookUtils";

interface Book { id: string; title: string; author: string; description: string; priceCents: number; coverUrl?: string; linkUrl?: string }
// Compra de libros para padres y alumnos: el saldo de impresiones del alumno cubre parte del precio y el resto se paga por BBVA o PayPal.
export default function BookShop() {
  const { role, user } = useAuth(); const cfg = useSettings();
  const [sts, setSts] = useState<Student[] | null>(null); const [sel, setSel] = useState(""); const [books, setBooks] = useState<Book[]>([]); const [bal, setBal] = useState<number | null>(null); const [orders, setOrders] = useState<BookOrder[]>([]);
  const [useCredit, setUseCredit] = useState(true); const [method, setMethod] = useState<"bbva" | "paypal">("bbva"); const [last, setLast] = useState<{ folio: string; pay: number; method: string } | null>(null);
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const rid = useRef<string>(crypto.randomUUID());
  const loadOrders = () => getDocs(query(collection(db, "bookOrders"), where("buyerId", "==", user!.uid))).then(x => setOrders(x.docs.map(d => ({ ...d.data(), id: d.id }) as BookOrder).sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)))).catch(() => {});
  useEffect(() => {
    list<Student>("students", role === "padre" ? where("guardianUids", "array-contains", user!.uid) : where("userId", "==", user!.uid)).then(r => { setSts(r); if (r[0]) setSel(r[0].id); }).catch(() => { setErr("No se pudo cargar la información."); setSts([]); });
    getDocs(query(collection(db, "books"), where("available", "==", true))).then(x => setBooks(x.docs.map(d => ({ ...d.data(), id: d.id }) as Book).sort((a, b) => a.title.localeCompare(b.title)))).catch(() => {}); loadOrders();
  }, []);
  const refreshBalance = () => { if (sel) bookBalanceFn({ studentId: sel }).then(r => setBal(r.data.balance)).catch(() => setBal(null)); };
  useEffect(() => { setBal(null); refreshBalance(); }, [sel]);

  async function buy(b: Book) {
    setErr(""); setLast(null); const { credit, pay } = bookSplit(bal ?? 0, b.priceCents, useCredit);
    if (!window.confirm(`Pedir «${b.title}» (${formatMXN(b.priceCents)})\n\nSaldo de impresiones aplicado: ${formatMXN(credit)}\nTotal a pagar: ${formatMXN(pay)}${pay > 0 ? ` por ${method === "paypal" ? "PayPal" : "transferencia BBVA"}` : ""}\n\n¿Confirmas el pedido?`)) return;
    setBusy(true);
    try { const r = await requestBookFn({ requestId: rid.current, bookId: b.id, studentId: sel, useCredit, payMethod: method }); rid.current = crypto.randomUUID(); setLast({ folio: r.data.folio, pay: r.data.payCents, method }); refreshBalance(); loadOrders(); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  const cancel = async (o: BookOrder) => { if (!window.confirm(`¿Cancelar el pedido ${o.folio}?`)) return; try { await cancelBookFn({ orderId: o.id }); refreshBalance(); loadOrders(); } catch (e) { setErr(errText(e)); } };
  if (sts === null) return <p>Cargando…</p>;
  if (!sts.length) return <div className="card text-sm text-slate-600">Todavía no hay un alumno vinculado a tu cuenta.</div>;
  const wa = `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(last ? `Hola, ya pagué mi pedido ${last.folio} de libros por ${formatMXN(last.pay)}. Envío mi comprobante.` : "")}`;
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Libros</h1>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      <div className="card flex flex-wrap items-center gap-4 text-sm">{sts.length > 1 && <select className="input max-w-xs" value={sel} onChange={e => setSel(e.target.value)} aria-label="Alumno">{sts.map(s => <option key={s.id} value={s.id}>{s.fullName}</option>)}</select>}
        <div>Saldo de impresiones: <b className="text-brand">{bal === null ? "…" : formatMXN(bal)}</b></div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={useCredit} onChange={e => setUseCredit(e.target.checked)} />Usar mi saldo para pagar</label>
        <label className="flex items-center gap-2">Pagar el resto por<select className="input py-1" value={method} onChange={e => setMethod(e.target.value as "bbva" | "paypal")}>{cfg.bankClabe && <option value="bbva">Transferencia {cfg.bankName || "BBVA"}</option>}{cfg.paypalLink && <option value="paypal">PayPal</option>}{!cfg.bankClabe && !cfg.paypalLink && <option value="bbva">Transferencia</option>}</select></label></div>
      {last && <div role="status" className="card space-y-1 border-l-4 border-gold text-sm"><b className="text-brand">Pedido {last.folio} registrado.</b>
        {last.pay === 0 ? <p>Quedó pagado con tu saldo de impresiones. La academia te avisará cuando puedas recoger tu libro.</p> : <>
          <p>Falta pagar <b>{formatMXN(last.pay)}</b>:</p>
          {last.method === "bbva" && <p>Transferencia {cfg.bankName || "bancaria"}: <b>{cfg.bankHolder}</b> · CLABE o tarjeta <b>{cfg.bankClabe}</b>. Pon como concepto <b>{last.folio}</b>.</p>}
          {last.method === "paypal" && <p>PayPal: <a className="text-brand underline" href={cfg.paypalLink} target="_blank" rel="noopener noreferrer">{cfg.paypalLink}</a> (pon <b>{last.folio}</b> en la nota).</p>}
          <a className="btn-gold mt-1" href={wa} target="_blank" rel="noopener noreferrer">Enviar comprobante por WhatsApp</a></>}</div>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{books.length === 0 && <p className="text-sm text-slate-500">Por ahora no hay libros disponibles.</p>}
        {books.map(b => { const { credit, pay } = bookSplit(bal ?? 0, b.priceCents, useCredit); return (
          <div key={b.id} className="card flex flex-col">{b.coverUrl && <img src={coverSrc(b.coverUrl)} alt={`Portada de ${b.title}`} loading="lazy" className="mb-3 h-44 w-full rounded-lg bg-mist object-contain p-2" />}<b className="text-brand">{b.title}</b>{b.author && <div className="text-xs text-slate-500">{b.author}</div>}{b.description && <p className="mt-1 text-sm text-slate-600">{b.description}</p>}
            <div className="mt-auto space-y-1 pt-3 text-sm"><div>Precio: <b>{formatMXN(b.priceCents)}</b></div>{bal !== null && <div className="text-slate-600">Con tu saldo: {formatMXN(credit)} · A pagar: <b className="text-brand">{formatMXN(pay)}</b></div>}
              {b.linkUrl && <a className="btn-ghost w-full" href={b.linkUrl} target="_blank" rel="noopener noreferrer">Ver libro</a>}<button className="btn-primary w-full" onClick={() => buy(b)} disabled={busy || bal === null}>Pedir</button></div></div>); })}</div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Pedido</th><th>Libro</th><th>Alumno</th><th>Con saldo</th><th>A pagar</th><th>Estado</th><th></th></tr></thead><tbody>
        {orders.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={7}>Aún no has pedido libros.</td></tr>}
        {orders.map(o => <tr key={o.id} className="border-t"><td className="p-3">{o.folio}</td><td>{o.title}</td><td>{o.studentName}</td><td>{formatMXN(o.creditUsedCents)}</td><td>{formatMXN(o.payCents)}</td><td>{ORDER_STATUS[o.status]}</td><td className="pr-3 text-right">{o.status === "pendiente_pago" && <button className="text-red-700 underline" onClick={() => cancel(o)}>Cancelar</button>}</td></tr>)}</tbody></table></div></div>
  );
}
