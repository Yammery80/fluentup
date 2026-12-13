import { useState } from "react";
import PaymentsPage from "./PaymentsPage";
import ReceptionPage from "./ReceptionPage";
import OperatingExpensesPage from "./OperatingExpensesPage";
import GraduationReport from "./GraduationReport";

// Reportes del contador: consulta con filtros y exportación a CSV. El PDF está en recibos, cortes y reportes de alumnos.
const TABS = ["Cobranza", "Entregas de maestros", "Gastos operativos", "Fondo de graduación"];
export default function AccountantReports() {
  const [t, setT] = useState(0);
  return (<div className="space-y-4"><div className="flex flex-wrap gap-1 border-b">{TABS.map((x, i) => <button key={x} onClick={() => setT(i)} className={`px-3 py-2 text-sm ${t === i ? "border-b-2 border-gold font-semibold text-brand" : "text-slate-500"}`}>{x}</button>)}</div>
    {t === 0 && <PaymentsPage mode="view" />}{t === 1 && <ReceptionPage readonly />}{t === 2 && <OperatingExpensesPage readonly />}{t === 3 && <GraduationReport />}</div>);
}
