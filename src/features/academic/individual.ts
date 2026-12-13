import { doc, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { PlanKind, Slot, buildIndividualPlan } from "../../lib/calc";

export const DAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
// Alumnos individuales: cada uno tiene un «grupo» propio (ind_<id>) con su calendario anual, generado con su horario y el tipo de cada clase.
export async function writeIndividualPlan(o: { groupId: string; teacherId: string; slots: Slot[]; start: string; months: number; kind?: PlanKind }) {
  const items = buildIndividualPlan(o.start, o.slots, o.months, o.kind ?? "ingles");
  for (let i = 0; i < items.length; i += 400) {           // lotes: Firestore admite 500 escrituras por lote
    const b = writeBatch(db);
    // ID fijo: generar dos veces no duplica clases.
    items.slice(i, i + 400).forEach(it => b.set(doc(db, "lessons", `${o.groupId}_${String(it.seq).padStart(3, "0")}`), { ...it, groupId: o.groupId, teacherId: o.teacherId, time: o.slots[it.slot]?.time ?? "",
      topic: "", objective: "", description: "", activities: "", deliverables: "", materials: "", status: "programada", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    await b.commit();
  }
  await updateDoc(doc(db, "groups", o.groupId), { planGenerated: true });
  return items.length;
}
