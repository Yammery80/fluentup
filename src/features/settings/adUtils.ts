import { isoDate } from "../../lib/calc";
// Anuncios de la página pública (colección siteAds).
export interface Ad { id: string; title: string; description: string; linkUrl: string; linkLabel: string; imageUrl: string; badge: string; kind: "periodo" | "permanente"; startDate: string; endDate: string; days: number; active: boolean }
export type AdState = "permanente" | "vigente" | "programado" | "vencido" | "pausado";
const day = (s: string) => new Date(s + "T00:00:00");
export const todayIso = () => isoDate(new Date());
/** Último día en que se muestra: el día de inicio cuenta como el día 1. */
export function addDaysIso(start: string, days: number) { const d = day(start); d.setDate(d.getDate() + days - 1); return isoDate(d); }
export const daysLeft = (ad: Ad, today = todayIso()) => Math.round((day(ad.endDate).getTime() - day(today).getTime()) / 86400000);
export function adState(ad: Ad, today = todayIso()): AdState {
  if (!ad.active) return "pausado"; if (ad.kind === "permanente") return "permanente";
  if (today < ad.startDate) return "programado"; if (today > ad.endDate) return "vencido"; return "vigente";
}
export const isLive = (ad: Ad) => { const s = adState(ad); return s === "permanente" || s === "vigente"; };
export const fmtDay = (s: string) => day(s).toLocaleDateString("es-MX", { day: "numeric", month: "long" });
/** Texto corto para la tarjeta pública de un anuncio por periodo. */
export function timeLabel(ad: Ad) { const n = daysLeft(ad); return n <= 0 ? "Último día" : n === 1 ? "Queda 1 día" : n <= 7 ? `Quedan ${n} días` : `Hasta el ${fmtDay(ad.endDate)}`; }
