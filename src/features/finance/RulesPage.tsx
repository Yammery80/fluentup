import { useEffect, useState } from "react";
import { formatMXN, pesosToCents } from "../../lib/money";
import { errText, getRulesFn, saveRulesFn } from "../../lib/api";
import { FinRules, Mod } from "./financeData";

interface Row { key: string; label: string; beneficiary: string; S: string; F: string }
const MODS: [Mod, string][] = [["S", "Entre semana"], ["F", "Fin de semana"]];
const peso = (c: number) => String(c / 100);

// Reglas de reparto de cada clase. Solo el administrador las modifica; cada cambio crea una versión nueva.
export default function RulesPage({ canEdit, title }: { canEdit: boolean; title: string }) {
  const [meta, setMeta] = useState<{ version: number; isDefault: boolean; updatedAt: number | null; reason: string | null } | null>(null);
  const [rows, setRows] = useState<Row[]>([]); const [price, setPrice] = useState({ S: "", F: "" });
  const [reason, setReason] = useState(""); const [err, setErr] = useState(""); const [ok, setOk] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const r = (await getRulesFn({})).data, x: FinRules = r.rules;
      setMeta({ version: x.version, isDefault: r.isDefault, updatedAt: r.updatedAt, reason: r.reason });
      setRows(x.items.map(i => ({ key: i.key, label: i.label, beneficiary: i.beneficiary ?? "", S: peso(i.cents.S), F: peso(i.cents.F) })));
      setPrice({ S: peso(x.classPriceCents.S), F: peso(x.classPriceCents.F) });
    } catch (e) { setErr(errText(e)); }
  };
  useEffect(() => { load(); }, []);
  const sumOf = (m: Mod) => rows.reduce((a, r) => a + pesosToCents(Number(r[m] || 0)), 0);
  const fits = (m: Mod) => sumOf(m) === pesosToCents(Number(price[m] || 0));
  const upd = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => j === i ? { ...r, [k]: v } : r));

  async function save() {
    setErr(""); setOk("");
    if (!fits("S") || !fits("F")) return setErr("El reparto de cada modalidad debe sumar exactamente el precio de la clase.");
    if (reason.trim().length < 5) return setErr("Escribe el motivo del cambio (mínimo 5 caracteres).");
    setBusy(true);
    try {
      const r = await saveRulesFn({ reason, classPriceCents: { S: pesosToCents(Number(price.S)), F: pesosToCents(Number(price.F)) },
        items: rows.map(x => ({ key: x.key, label: x.label, kind: "perClass" as const, beneficiary: x.beneficiary, cents: { S: pesosToCents(Number(x.S || 0)), F: pesosToCents(Number(x.F || 0)) } })) });
      setOk(`Guardado como versión ${r.data.version}. Los registros anteriores conservan la regla con la que se calcularon.`); setReason(""); await load();
    } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  const cell = (i: number, m: Mod) => canEdit ? <input className="input w-24 py-1" type="number" step="0.5" min="0" value={rows[i][m]} onChange={e => upd(i, m, e.target.value)} /> : formatMXN(pesosToCents(Number(rows[i][m])));
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">{title}</h1>
      {meta && <p className="text-sm text-slate-600">{meta.isDefault ? "Reglas predeterminadas de la hoja del contador (aún sin cambios)." : `Versión ${meta.version}${meta.updatedAt ? " · " + new Date(meta.updatedAt).toLocaleDateString("es-MX") : ""}${meta.reason ? " · " + meta.reason : ""}`}</p>}
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      {ok && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-700">{ok}</p>}
      <div className="card grid gap-3 text-sm md:grid-cols-2">{MODS.map(([m, l]) => <div key={m}><b className="text-brand">{l}</b>
        <div className="mt-1 grid grid-cols-2 gap-2"><label className="text-xs text-slate-500">Precio por clase<input className="input mt-1" type="number" disabled={!canEdit} value={price[m]} onChange={e => setPrice({ ...price, [m]: e.target.value })} /></label>
          <div className="text-xs text-slate-500">Pago al maestro por alumno y clase<div className="mt-2 text-base font-semibold text-brand">{formatMXN(pesosToCents(Number(rows.find(r => r.key === "maestros")?.[m] ?? 0)))}</div></div></div></div>)}</div>
      <div className="card overflow-x-auto p-0"><table className="w-full text-left text-sm"><thead className="bg-mist text-slate-600"><tr><th className="p-3">Concepto (por cada clase)</th><th>Beneficiario</th><th>Entre semana</th><th>Fin de semana</th></tr></thead><tbody>
        {rows.map((r, i) => <tr key={r.key} className="border-t"><td className="p-3">{r.label}</td><td>{canEdit ? <input className="input w-36 py-1" value={r.beneficiary} onChange={e => upd(i, "beneficiary", e.target.value)} /> : r.beneficiary || "—"}</td><td>{cell(i, "S")}</td><td>{cell(i, "F")}</td></tr>)}
        <tr className="border-t bg-mist font-semibold"><td className="p-3" colSpan={2}>Suma del reparto</td>{MODS.map(([m]) => <td key={m} className={fits(m) ? "text-emerald-700" : "text-red-700"}>{formatMXN(sumOf(m))} {fits(m) ? "✓ cuadra" : `✗ debe sumar ${formatMXN(pesosToCents(Number(price[m] || 0)))}`}</td>)}</tr></tbody></table></div>
      {canEdit ? <div className="card space-y-2"><input className="input" placeholder="Motivo del cambio (obligatorio)" value={reason} onChange={e => setReason(e.target.value)} />
        <button className="btn-primary" onClick={save} disabled={busy || !fits("S") || !fits("F")}>{busy ? "Guardando…" : "Guardar como nueva versión"}</button></div>
        : <p className="text-xs text-slate-500">Solo el administrador puede modificar estas reglas.</p>}
    </div>
  );
}
