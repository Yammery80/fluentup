import { FormEvent, useEffect, useState } from "react";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage, auth } from "../../lib/firebase";
import { saveSettingsFn, errText } from "../../lib/api";
import { Settings, normalizeWhatsapp, useSettings } from "./useSettings";

const FIELDS: [keyof Settings, string][] = [["academyName","Nombre de la academia"],["phone","Teléfono"],["email","Correo"],["address","Dirección"],["hours","Horarios"],["bankName","Banco para pagos (ej. BBVA)"],["bankHolder","Titular de la cuenta"],["bankClabe","CLABE (18 dígitos) o número de tarjeta"],["paypalLink","Enlace de PayPal (https://paypal.me/…)"]];

export default function SettingsPage() {
  const current = useSettings();
  const [form, setForm] = useState<Settings>(current);
  const [wa, setWa] = useState(""); const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [busy, setBusy] = useState(false);
  useEffect(() => { setForm(current); setWa("+" + current.whatsapp); }, [current.academyName, current.whatsapp, current.logoUrl, current.phone, current.email, current.address, current.hours, current.bankName, current.bankHolder, current.bankClabe, current.paypalLink]);

  async function save(e: FormEvent) {
    e.preventDefault(); setMsg(null);
    const num = normalizeWhatsapp(wa);
    if (!num) return setMsg({ ok: false, t: "El WhatsApp debe tener 10 dígitos (o lada + número)." });
    if (form.academyName.trim().length < 3) return setMsg({ ok: false, t: "Escribe el nombre de la academia." });
    if (file && (!file.type.startsWith("image/") || file.size > 2 * 1024 * 1024)) return setMsg({ ok: false, t: "El logo debe ser una imagen de máximo 2 MB." });
    setBusy(true);
    try {
      let logoUrl = form.logoUrl;
      if (file) { const r = ref(storage, `branding/logo-${Date.now()}`); await uploadBytes(r, file); logoUrl = await getDownloadURL(r); }
      await saveSettingsFn({ doc: "main", data: { academyName: form.academyName, logoUrl, whatsapp: num, phone: form.phone, email: form.email, address: form.address, hours: form.hours, bankName: form.bankName, bankHolder: form.bankHolder, bankClabe: form.bankClabe, paypalLink: form.paypalLink } });
      setFile(null); setMsg({ ok: true, t: "Cambios guardados. Ya se ven en la página pública." });
    } catch (x) { setMsg({ ok: false, t: errText(x) }); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={save} className="card max-w-xl space-y-4">
      <h1 className="text-2xl font-bold text-brand">Configuración institucional</h1>
      {FIELDS.map(([k, label]) => (
        <label key={k} className="block text-sm font-medium">{label}
          <input className="input mt-1" value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} /></label>))}
      <label className="block text-sm font-medium">WhatsApp
        <input className="input mt-1" value={wa} onChange={e => setWa(e.target.value)} placeholder="+52 247 122 8570" /></label>
      <div className="text-sm font-medium">Logo
        {form.logoUrl && <img src={form.logoUrl} alt="Logo actual" className="my-2 h-16 object-contain" />}
        <input className="mt-1 block text-sm" type="file" accept="image/*" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg p-2 text-sm ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{msg.t}</p>}
      <button className="btn-primary" disabled={busy}>{busy ? "Guardando…" : "Guardar cambios"}</button>
    </form>
  );
}
