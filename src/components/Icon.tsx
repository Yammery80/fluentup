import { ReactNode } from "react";
const P = (d: string) => <path d={d} />;
const ICONS: Record<string, ReactNode> = {
  home: P("M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6"),
  users: <><circle cx="9" cy="8" r="3.5" />{P("M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 010 7M18 14.3c2.2.6 3.5 2.6 3.5 5.7")}</>,
  cap: P("M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6"),
  clock: <><circle cx="12" cy="12" r="9" />{P("M12 7v5l3 2")}</>,
  book: P("M4 4.5A2.5 2.5 0 016.5 2H20v17H6.5A2.5 2.5 0 004 21.5zM4 4.5v17"),
  cash: <><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="3" /></>,
  chart: P("M4 20V10M10 20V4M16 20v-7M22 20H2"),
  file: P("M6 2h8l5 5v15H6zM14 2v5h5M9 13h6M9 17h6"),
  megaphone: P("M3 10v4h4l8 5V5L7 10zM18.5 8.5a5 5 0 010 7"),
  settings: <>{P("M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1")}<circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></>,
  globe: <><circle cx="12" cy="12" r="9" />{P("M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18")}</>,
  check: P("M5 12.5l4.5 4.5L19 7.5"),
  plus: P("M12 5v14M5 12h14"),
  chat: P("M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"),
  laptop: P("M4 5h16v11H4zM2 19h20"),
  table: <><rect x="3" y="4" width="18" height="16" rx="1" />{P("M3 10h18M3 15h18M9 4v16")}</>,
  slides: <><rect x="3" y="4" width="18" height="12" rx="1" />{P("M12 16v4M8 20h8")}</>,
  sparkle: P("M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"),
  shield: P("M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4"),
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" />{P("M3 10h18M8 3v4M16 3v4")}</>,
  star: P("M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.3l1.1-6.2L3 9.7l6.2-.9z"),
  logout: P("M9 4H5v16h4M16 8l4 4-4 4M20 12H9"),
  menu: P("M4 7h16M4 12h16M4 17h16"),
  x: P("M6 6l12 12M18 6L6 18"),
  arrow: P("M5 12h14M13 6l6 6-6 6"),
  pin: <>{P("M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z")}<circle cx="12" cy="10" r="2.5" /></>,
  phone: P("M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"),
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" />{P("M3 7l9 6 9-6")}</>,
  wallet: P("M3 7h16a2 2 0 012 2v10H5a2 2 0 01-2-2zM3 7V6a2 2 0 012-2h11M16 14h2"),
  clipboard: P("M9 4h6v3H9zM7 5H5v16h14V5h-2M9 12h6M9 16h4"),
  trend: P("M3 17l6-6 4 4 8-8M15 7h6v6"),
};
export default function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{ICONS[name] ?? ICONS.file}</svg>;
}
/** Elige el ícono del menú lateral según el nombre de la sección. */
export function navIcon(label: string): string {
  const l = label.toLowerCase();
  const map: [string, string][] = [["anuncio", "sparkle"], ["tienda", "wallet"], ["dashboard", "home"], ["usuario", "users"], ["alumno", "cap"], ["hijos", "cap"], ["maestro", "users"], ["horario", "clock"], ["clases", "clock"], ["calendario", "calendar"],
    ["acad", "book"], ["libro", "book"], ["plan", "clipboard"], ["evalua", "clipboard"], ["calific", "star"], ["progreso", "trend"], ["asistencia", "check"], ["poner", "clock"],
    ["finanza", "wallet"], ["pago", "cash"], ["gasto", "cash"], ["dinero", "cash"], ["cobranza", "cash"], ["distribuci", "chart"], ["corte", "file"], ["reporte", "chart"],
    ["comunicado", "megaphone"], ["configura", "settings"], ["p\u00e1gina", "globe"]];
  return map.find(([k]) => l.includes(k))?.[1] ?? "file";
}
