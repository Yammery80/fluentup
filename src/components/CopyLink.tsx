import { useState } from "react";

// Muestra un enlace que se entrega una sola vez, con botón para copiarlo y para enviarlo por WhatsApp.
export default function CopyLink({ title, link }: { title: string; link: string }) {
  const [ok, setOk] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(link); }
    catch { const t = document.createElement("textarea"); t.value = link; document.body.appendChild(t); t.select(); document.execCommand("copy"); document.body.removeChild(t); }
    setOk(true); setTimeout(() => setOk(false), 2000);
  }
  return (
    <div role="status" className="card space-y-2 text-sm"><b>{title}</b> Envía este enlace para que cree su contraseña (se muestra una sola vez):
      <div className="flex flex-col gap-2 sm:flex-row">
        <input readOnly className="input" value={link} onFocus={e => e.currentTarget.select()} aria-label="Enlace" />
        <button className="btn-primary whitespace-nowrap" onClick={copy}>{ok ? "¡Copiado!" : "Copiar enlace"}</button>
        <a className="btn-gold whitespace-nowrap" href={`https://wa.me/?text=${encodeURIComponent("Hola, este es tu enlace para crear tu contraseña en Fluent Up Academy: " + link)}`} target="_blank" rel="noopener noreferrer">Enviar por WhatsApp</a>
      </div>
    </div>
  );
}
