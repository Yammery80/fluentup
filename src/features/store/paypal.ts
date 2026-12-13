// El Client ID de PayPal es público (va en el navegador). El Secret NUNCA: vive solo en Firebase Secret Manager.
const CLIENT_ID = import.meta.env.VITE_PAYPAL_CLIENT_ID as string | undefined;
export const paypalConfigured = !!CLIENT_ID;
let loading: Promise<any> | null = null;
export function loadPayPal(): Promise<any> {
  if (!CLIENT_ID) return Promise.reject(new Error("PayPal no está configurado."));
  if ((window as any).paypal) return Promise.resolve((window as any).paypal);
  if (!loading) loading = new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(CLIENT_ID)}&currency=MXN&intent=capture&locale=es_MX`;
    s.onload = () => ok((window as any).paypal); s.onerror = () => { loading = null; fail(new Error("No se pudo cargar PayPal.")); };
    document.head.appendChild(s);
  });
  return loading;
}
