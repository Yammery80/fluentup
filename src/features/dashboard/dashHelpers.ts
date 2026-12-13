import { isoDate } from "../academic/data";
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const shortMonth = (k: string) => MES[Number(k.slice(5, 7)) - 1];
export const todayIso = () => isoDate(new Date());
export const monthStart = () => { const d = new Date(); return isoDate(new Date(d.getFullYear(), d.getMonth(), 1)); };
export function lastMonths(n: number) { const d = new Date(), out: string[] = []; for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`); } return out; }
export function byMonth(rows: { date: string; amountCents: number }[], months: string[]) { return months.map(m => ({ label: shortMonth(m), value: rows.filter(r => r.date.startsWith(m)).reduce((a, r) => a + r.amountCents, 0) })); }
export const sumC = (r: { amountCents: number }[]) => r.reduce((a, x) => a + x.amountCents, 0);
