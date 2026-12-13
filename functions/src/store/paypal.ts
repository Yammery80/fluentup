import { defineSecret, defineString } from "firebase-functions/params";

// Credenciales: el Secret vive en Secret Manager (firebase functions:secrets:set PAYPAL_SECRET). El resto son parámetros públicos de functions/.env.
export const PAYPAL_SECRET = defineSecret("PAYPAL_SECRET");
export const PAYPAL_CLIENT_ID = defineString("PAYPAL_CLIENT_ID");
export const PAYPAL_ENV = defineString("PAYPAL_ENV", { default: "sandbox" });        // "sandbox" (pruebas) o "live" (cobros reales)
export const PAYPAL_WEBHOOK_ID = defineString("PAYPAL_WEBHOOK_ID", { default: "" });

const base = () => (PAYPAL_ENV.value() === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");
export const money = (cents: number) => (cents / 100).toFixed(2);

let tok: { v: string; exp: number } | null = null;
async function token(): Promise<string> {
  if (tok && tok.exp > Date.now()) return tok.v;
  const auth = Buffer.from(`${PAYPAL_CLIENT_ID.value()}:${PAYPAL_SECRET.value()}`).toString("base64");
  const r = await fetch(`${base()}/v1/oauth2/token`, { method: "POST", headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" }, body: "grant_type=client_credentials" });
  const d: any = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error(`PayPal auth ${r.status}`);
  tok = { v: d.access_token, exp: Date.now() + Math.max(0, (d.expires_in ?? 300) - 60) * 1000 };
  return tok.v;
}
export interface PPRes { ok: boolean; status: number; data: any }
async function pp(path: string, method: string, body?: string, extra: Record<string, string> = {}): Promise<PPRes> {
  const r = await fetch(`${base()}${path}`, { method, body, headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json", ...extra } });
  return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
}

export interface OrderLine { productId: string; title: string; priceCents: number }
/** Crea la orden en PayPal con el monto calculado en el servidor. Pagos en MXN, producto digital (sin envío). */
export function createPayPalOrder(o: { orderId: string; folio: string; items: OrderLine[]; totalCents: number }) {
  const cur = "MXN";
  return pp("/v2/checkout/orders", "POST", JSON.stringify({
    intent: "CAPTURE",
    purchase_units: [{ custom_id: o.orderId, invoice_id: o.folio, description: "Fluent Up Store · libros digitales",
      amount: { currency_code: cur, value: money(o.totalCents), breakdown: { item_total: { currency_code: cur, value: money(o.totalCents) } } },
      items: o.items.map(i => ({ name: i.title.slice(0, 120), quantity: "1", unit_amount: { currency_code: cur, value: money(i.priceCents) }, category: "DIGITAL_GOODS" })) }],
    application_context: { brand_name: "Fluent Up Academy", locale: "es-MX", shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" },
  }), { "PayPal-Request-Id": `create-${o.orderId}` });
}
// PayPal-Request-Id hace que repetir la misma captura devuelva el mismo resultado en vez de cobrar dos veces.
export const capturePayPalOrder = (ppOrderId: string) => pp(`/v2/checkout/orders/${encodeURIComponent(ppOrderId)}/capture`, "POST", "{}", { "PayPal-Request-Id": `capture-${ppOrderId}` });
export const getPayPalOrder = (ppOrderId: string) => pp(`/v2/checkout/orders/${encodeURIComponent(ppOrderId)}`, "GET");

/** Verifica la firma de un webhook con la API de PayPal. Se envía el cuerpo EXACTO recibido (sin reserializar). */
export async function verifyWebhook(h: Record<string, unknown>, rawBody: string, webhookId: string): Promise<boolean> {
  const g = (k: string) => JSON.stringify(String(h[k] ?? ""));
  const body = `{"auth_algo":${g("paypal-auth-algo")},"cert_url":${g("paypal-cert-url")},"transmission_id":${g("paypal-transmission-id")},"transmission_sig":${g("paypal-transmission-sig")},"transmission_time":${g("paypal-transmission-time")},"webhook_id":${JSON.stringify(webhookId)},"webhook_event":${rawBody}}`;
  const r = await pp("/v1/notifications/verify-webhook-signature", "POST", body);
  return r.ok && r.data?.verification_status === "SUCCESS";
}
