import { useEffect, useState } from "react";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN } from "../../lib/money";
import { cancelBookFn, confirmBookPayFn, deliverBookFn, errText } from "../../lib/api";
import { BookOrder, ORDER_STATUS } from "./bookData";

// Pedidos de libros (administrador): confirma el pago del resto, marca la entrega o cancela un pedido pendiente.
export default function BookOrdersAdmin() {
  const [rows, setRows] = useState<BookOrder[] | null>(null); const [filter, setFilter] = useState("abiertos"); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => { try { setRows((await getDocs(query(collection(db, "bookOrders"), orderBy("createdAt", "desc"), limit(200)))).docs.map(d => ({ ...d.data(), id: d.id }) as BookOrder)); } catch { setErr("No se pudieron cargar los pedidos."); setRows([]); } };
  useEffect(() => { load(); }, []);
  const run = async (fn: () => Promise<void>) => { setErr(""); setOk(""); setBusy(true); try { await fn(); await load(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  const pay = (o: BookOrder) => { const reference = window.prompt(`Pedido ${o.folio}: ${formatMXN(o.payCents)} por ${o.payMethod === "paypal" ? "PayPal" : "transferencia"}.\\nEscribe la referencia o folio del pago:`); if (reference) run(async () => { await confirmBookPayFn({ orderId: o.id, reference }); setOk("Pago confirmado. Quedó como ingreso en banco en el corte de caja."); }); };
  const shown = (rows ?? []).filter(o => filter === "todos" || (filter === "abiertos" ? o.status === "pendiente_pago" || o.status === "pagado" : o.status === filter));
  return (
    <div className="space-y-4">
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}{ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <select className="input max-w-[13rem]" value={filter} onChange={e => setFilter(e.target.value)}><option value="abiertos">Por atender</option><option value="todos">Todos</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Pedido</th><th>Libro</th><th>Alumno · quién pidió</th><th>Precio</th><th>Con saldo</th><th>A pagar</th><th>Estado</th><th></th></tr></thead><tbody>
        {rows === null && <tr><td className="p-4" colSpan={8}>Cargando…</td></tr>}{rows && shown.length === 0 && <tr><td className="p-4 text-slate-500" colSpan={8}>No hay pedidos en esta vista.</td></tr>}
        {shown.map(o => <tr key={o.id} className="border-t"><td className="p-3">{o.folio}</td><td>{o.title}</td><td>{o.studentName}<div className="text-xs text-slate-500">{o.buyerName}</div></td><td>{formatMXN(o.priceCents)}</td><td>{formatMXN(o.creditUsedCents)}</td><td>{formatMXN(o.payCents)}{o.payMethod && <span className="text-xs text-slate-500"> · {o.payMethod === "paypal" ? "PayPal" : "BBVA"}</span>}</td>
          <td>{ORDER_STATUS[o.status]}{o.reference && <div className="text-xs text-slate-500">Ref. {o.reference}</div>}</td>
          <td className="space-x-3 whitespace-nowrap pr-3 text-right">{o.status === "pendiente_pago" && <><button className="text-brand underline" onClick={() => pay(o)} disabled={busy}>Confirmar pago</button><button className="text-red-700 underline" onClick={() => run(async () => { await cancelBookFn({ orderId: o.id }); setOk("Pedido cancelado."); })} disabled={busy}>Cancelar</button></>}
            {o.status === "pagado" && <button className="text-brand underline" onClick={() => run(async () => { await deliverBookFn({ orderId: o.id }); setOk("Pedido marcado como entregado."); })} disabled={busy}>Marcar entregado</button>}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-slate-500">La parte pagada con saldo de impresiones se mueve de «Impresiones» a «Venta de libros» en la siguiente distribución. El resto, al confirmarse, entra como ingreso en banco.</p></div>
  );
}
