import { useEffect, useState } from "react";
import { where } from "firebase/firestore";
import { useAuth } from "../auth/AuthContext";
import { Student, list } from "./data";
import StudentDetail from "./StudentDetail";

// Vista del alumno (su propio expediente) y del padre (elige a uno de sus hijos).
export default function MyStudent({ tab }: { tab: number }) {
  const { role, user } = useAuth(); const [rows, setRows] = useState<Student[] | null>(null); const [sel, setSel] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { list<Student>("students", role === "padre" ? where("guardianUids", "array-contains", user!.uid) : where("userId", "==", user!.uid))
    .then(r => { setRows(r); if (r[0]) setSel(r[0].id); }).catch(() => setErr("No se pudo cargar la información.")); }, []);
  if (err) return <p role="alert" className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</p>;
  if (!rows) return <p>Cargando…</p>;
  if (!rows.length) return <div className="card text-sm text-slate-600">Todavía no hay un alumno vinculado a tu cuenta. Pide a la academia que lo vincule.</div>;
  return (<div className="space-y-4">
    {rows.length > 1 && <select className="input max-w-xs" value={sel} onChange={e => setSel(e.target.value)} aria-label="Elegir hijo">{rows.map(r => <option key={r.id} value={r.id}>{r.fullName}</option>)}</select>}
    <StudentDetail id={sel} key={sel + tab} initialTab={tab} embedded /></div>);
}
