import { useState } from "react";
import DistributionPage from "./DistributionPage";
import RulesPage from "./RulesPage";

export default function DistributionHub({ canEditRules, readonly }: { canEditRules: boolean; readonly: boolean }) {
  const [t, setT] = useState(0);
  return (
    <div className="space-y-4"><h1 className="text-2xl font-bold text-brand">Distribución financiera</h1>
      <div className="flex gap-1 border-b">{["Distribuciones", "Reglas"].map((x, i) => <button key={x} onClick={() => setT(i)} className={`px-3 py-2 text-sm ${t === i ? "border-b-2 border-gold font-semibold text-brand" : "text-slate-500"}`}>{x}</button>)}</div>
      {t === 0 ? <DistributionPage readonly={readonly} /> : <RulesPage canEdit={canEditRules} title="Reglas de distribución" />}</div>
  );
}
