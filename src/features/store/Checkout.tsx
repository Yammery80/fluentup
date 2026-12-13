import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { httpsCallable } from "firebase/functions";
import { functions } from "../../lib/firebase";
import { useAuth } from "../auth/AuthContext";
import { loadPayPal, paypalConfigured } from "./paypal";
import { Product } from "./storeData";

const createOrder = httpsCallable<{ productId: string; email: string }, { orderId: string; paypalOrderId: string; accessToken: string }>(functions, "createStoreOrder");
const captureOrder = httpsCallable<{ orderId: string; token: string }, { status: string; folio: string }>(functions, "captureStoreOrder");
const errMsg = (e: unknown) => (e as { message?: string })?.message || "Ocurrió un problema. Inténtalo de nuevo.";

// Compra de un libro digital. Invitado: solo correo. El precio lo calcula el servidor; aquí solo se muestra.
export default function Checkout({ p }: { p: Product }) {
  const nav = useNavigate(); const { user } = useAuth();
  const [open, setOpen] = useState(false), [email, setEmail] = useState(user?.email ?? ""), [email2, setEmail2] = useState(user?.email ?? ""), [ok, setOk] = useState(false);
  const [pay, setPay] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null); const order = useRef<{ orderId: string; accessToken: string } | null>(null);

  useEffect(() => {
    if (!pay) return; let btns: any; let dead = false;
    loadPayPal().then(pp => { if (dead || !box.current) return;
      btns = pp.Buttons({ style: { layout: "vertical", shape: "rect", label: "pay" },
        createOrder: async () => { setErr(""); const r = (await createOrder({ productId: p.id, email: email.trim() })).data; order.current = r; return r.paypalOrderId; },
        onApprove: async () => { const o = order.current; if (!o) return; setBusy(true);
          try { await captureOrder({ orderId: o.orderId, token: o.accessToken }); nav(`/tienda/pedido/${o.orderId}?t=${o.accessToken}`); }
          catch (e) { setErr(errMsg(e)); setBusy(false); } },
        onCancel: () => setErr("Cancelaste el pago. Cuando quieras puedes intentarlo de nuevo."),
        onError: (e: unknown) => setErr(errMsg(e)) });
      btns.render(box.current); }).catch(e => setErr(errMsg(e)));
    return () => { dead = true; try { btns?.close(); } catch { /* ya cerrado */ } };
  }, [pay, p.id, email, nav]);

  const next = () => { setErr("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) return setErr("Escribe un correo válido.");
    if (email.trim().toLowerCase() !== email2.trim().toLowerCase()) return setErr("Los correos no coinciden.");
    if (!ok) return setErr("Debes aceptar las condiciones de compra.");
    setPay(true); };
  if (!paypalConfigured) return <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">El pago todavía no está configurado en este sitio.</p>;
  if (!open) return <button className="btn-gold mt-4 w-full py-3.5 text-base" onClick={() => setOpen(true)}>Comprar</button>;
  return (
    <div className="mt-4 space-y-3">
      {!pay ? <>
        <label className="block text-sm font-medium text-slate-700">Tu correo (aquí recibirás el libro)<input className="input mt-1" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="block text-sm font-medium text-slate-700">Confirma tu correo<input className="input mt-1" type="email" autoComplete="off" value={email2} onChange={e => setEmail2(e.target.value)} /></label>
        <label className="flex items-start gap-2 text-sm text-slate-600"><input type="checkbox" className="mt-1" checked={ok} onChange={e => setOk(e.target.checked)} />
          <span>Entiendo que es un <b>libro digital</b> (PDF) para uso personal y educativo, con <b>hasta 5 descargas</b>, y que <b>no tiene reembolso</b> una vez entregado.</span></label>
        <button className="btn-gold w-full py-3.5 text-base" onClick={next}>Continuar al pago</button>
      </> : <>
        <p className="text-sm text-slate-600">Pagarás <b>{p.title}</b> con PayPal (tarjeta o cuenta PayPal). Enviaremos el libro a <b>{email.trim()}</b>.</p>
        <div ref={box} className={busy ? "pointer-events-none opacity-40" : ""} />
        {busy && <p role="status" className="text-sm text-slate-600">Confirmando tu pago… no cierres esta página.</p>}
        {!busy && <button className="text-sm font-medium text-brand hover:underline" onClick={() => { setPay(false); setErr(""); }}>Cambiar correo</button>}
      </>}
      {err && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p>}
    </div>);
}
