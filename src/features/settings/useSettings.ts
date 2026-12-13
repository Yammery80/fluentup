import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../../lib/firebase";

export interface Settings { academyName: string; logoUrl: string; whatsapp: string; phone: string; email: string; address: string; hours: string; bankName: string; bankHolder: string; bankClabe: string; paypalLink: string }
export const DEFAULT_SETTINGS: Settings = {
  academyName: "Fluent Up Academy", logoUrl: "", whatsapp: "522471228570", phone: "", email: "", address: "", hours: "", bankName: "BBVA", bankHolder: "", bankClabe: "", paypalLink: "",
};
// Lee academySettings/main en vivo: un cambio del administrador aparece sin recargar.
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => onSnapshot(doc(db, "academySettings", "main"),
    s => setSettings({ ...DEFAULT_SETTINGS, ...(s.data() as Partial<Settings> | undefined) }),
    () => setSettings(DEFAULT_SETTINGS)), []);
  return settings;
}
// Acepta "247 122 8570" o "+52 247 122 8570" y devuelve solo dígitos con lada 52.
export function normalizeWhatsapp(raw: string): string | null {
  const d = raw.replace(/\D/g, "");
  if (d.length === 10) return "52" + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}
