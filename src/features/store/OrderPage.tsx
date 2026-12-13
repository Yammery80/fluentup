import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { httpsCallable } from "firebase/functions";
import { functions } from "../../lib/firebase";
import { formatMXN } from "../../lib/money";
import StoreLayout from "./StoreLayout";

interface OrderInfo { folio: string; status: string; totalCents: number; disputeOpen: boolean; items: { productId: string; title: string }[] }
const getStatus = httpsCallable<{ orderId: string; token: string }, OrderInfo>(functions, "getStoreOrderStatus");
const TEXT: Record<string, { title: string; body: string; tone: string }> = {
  pagado: { title: "¡Pago confirmado!", body: "Gracias por tu compra. Guarda tu folio.", tone: "emerald" },
  pendiente: { title: "Esperando la confirmación del pago", body: "PayPal aún está procesando tu pago. Esta página se actualiza sola; también puedes volver más tarde con este mismo enlace.", tone: "amber" },
  rechazado: { title: "El pago no fue aprobado", body: "No se realizó ningún cobro por este pedido. Puedes intentarlo de nuevo con otro método.", tone: "red" },
  cancelado: { title: "Pedido cancelado", body: "Este pedido no se completó.", tone: "slate" },
  reembolsado: { title: "Pedido reembolsado", body: "El pago de este pedido fue reembolsado y el acceso al libro se retiró.", tone: "slate" },
  contracargo: { title: "Pago revertido", body: "El pago de este pedido fue revertido y el acceso al libro se retiró.", tone: "red" },
};

// Confirmación de compra. El enlace (con su token privado) permite ver el pedido sin iniciar sesión.
export default function OrderPage() {
  const { orderId } = useParams<{ orderId: string }>(); const [sp] = useSearchParams(); const token = sp.get("t") ?? "";
  const [o, setO] = useState<OrderInfo | null>(null); const [err, setErr] = useState("");
  useEffect(() => {
    document.title = "Tu pedido | Fluent Up Academy"; if (!orderId) return; let dead = false, tries = 0, t: number;
    const run = async () => { try { const r = (await getStatus({ orderId, token })).data; if (dead) return; setO(r); if (r.status === "pendiente" && ++tries < 24) t = window.setTimeout(run, 5000); }
      catch (e) { if (!dead) setErr((e as { message?: string })?.message || "No pudimos cargar tu pedido."); } };
    run(); return () => { dead = true; window.clearTimeout(t); };
  }, [orderId, token]);
  const info = o ? TEXT[o.status] ?? TEXT.cancelado : null;
  const tone: Record<string, string> = { emerald: "bg-emerald-50 text-emerald-800", amber: "bg-amber-50 text-amber-800", red: "bg-red-50 text-red-800", slate: "bg-slate-100 text-slate-700" };
  return (
    <StoreLayout><div className="mx-auto max-w-2xl px-4 py-12">
      {!o && !err && <p className="text-slate-500">Cargando tu pedido…</p>}
      {err && <div className="card"><p role="alert" className="text-red-700">{err}</p><Link to="/tienda" className="btn-gold mt-4">Ir a la tienda</Link></div>}
      {o && info && <div className="card space-y-4">
        <div className={`rounded-xl p-4 ${tone[info.tone]}`}><h1 className="font-display text-2xl font-semibold !text-current">{info.title}</h1><p className="mt-1 text-sm">{info.body}</p></div>
        <dl className="grid gap-2 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Folio</dt><dd className="font-mono text-lg font-semibold text-brand">{o.folio}</dd></div><div><dt className="text-slate-500">Total</dt><dd className="text-lg font-semibold text-brand">{formatMXN(o.totalCents)}</dd></div></dl>
        <ul className="divide-y divide-slate-100 text-sm">{o.items.map(i => <li key={i.productId} className="py-2 font-medium text-slate-700">{i.title}</li>)}</ul>
        {o.status === "pagado" && <p className="rounded-xl bg-brand-tint p-3 text-sm text-slate-700">El botón de descarga de tu libro aparecerá en esta misma página.</p>}
        <Link to="/tienda" className="btn-ghost">Seguir viendo libros</Link></div>}
    </div></StoreLayout>);
}
