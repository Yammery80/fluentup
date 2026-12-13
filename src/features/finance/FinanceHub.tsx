import { useState } from "react";
import { useAuth } from "../auth/AuthContext";
import PaymentsPage from "./PaymentsPage";
import ReceptionPage from "./ReceptionPage";
import GraduationReport from "./GraduationReport";
import TeacherPaymentsPage from "./TeacherPaymentsPage";
import OperatingExpensesPage from "./OperatingExpensesPage";
import DistributionHub from "./DistributionHub";
import CashClosingsPage from "./CashClosingsPage";

const TABS = ["Cobranza", "Entregas", "Pago a maestros", "Gastos operativos", "Distribución", "Cortes", "Graduación"];
export default function FinanceHub() {
  const { role } = useAuth(); const [t, setT] = useState(0);
  return (
    <div className="space-y-4"><div className="flex flex-wrap gap-1 border-b">{TABS.map((x, i) => <button key={x} onClick={() => setT(i)} className={`px-3 py-2 text-sm ${t === i ? "border-b-2 border-gold font-semibold text-brand" : "text-slate-500"}`}>{x}</button>)}</div>
      {t === 0 && <PaymentsPage mode="view" />}{t === 1 && <ReceptionPage readonly />}{t === 2 && <TeacherPaymentsPage />}{t === 3 && <OperatingExpensesPage readonly={role !== "admin"} />}
      {t === 4 && <DistributionHub canEditRules={role === "admin"} readonly={role !== "admin"} />}{t === 5 && <CashClosingsPage />}{t === 6 && <GraduationReport />}</div>
  );
}
