import { isoDate, age, addMonths, buildPlan, progress } from "../../lib/calc";
import type { LType, PlanItem, PlanKind, Slot } from "../../lib/calc";
export { isoDate, age, addMonths, buildPlan, progress };
export type { LType, PlanItem, PlanKind, Slot };
import { collection, getDocs, query, QueryConstraint } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate } from "../../lib/money";

export type Modality = "S" | "F";
export type StudentModality = Modality | "M";   // M = alumno individual con clases de ambos tipos
export const MOD: Record<StudentModality, string> = { S: "Entre semana", F: "Fin de semana", M: "Individual (mixto)" };
export const STATUS = ["activo", "suspendido", "egresado", "baja"] as const;
export type Status = typeof STATUS[number];

export interface Program { id: string; name: string; durationMonths: number; active: boolean; published?: boolean; planKind?: PlanKind; weeklyCents: Record<Modality, number>; classCents?: Record<Modality, number> }   // weeklyCents = 2 × costo por clase
export interface Group { id: string; name: string; programId: string; modality: StudentModality; teacherId: string; schedule: string; active: boolean; individual?: boolean; studentId?: string }
export interface Student {
  id: string; code: string; fullName: string; birthDate: string; phone: string; programId: string; modality: StudentModality; individual?: boolean; schedule?: Slot[];
  groupId: string; teacherId: string; enrollmentDate: string; estimatedEndDate: string; status: Status; notes: string;
  guardianUids: string[]; userId?: string;
}
export async function list<T>(col: string, ...c: QueryConstraint[]): Promise<T[]> {
  return (await getDocs(query(collection(db, col), ...c))).docs.map(d => ({ id: d.id, ...d.data() }) as T);
}
export const showDate = (iso: string) => iso ? formatDate(new Date(iso + "T00:00:00")) : "—";

export type LStatus = "programada" | "impartida" | "cancelada";
export const LTYPE: Record<LType, string> = { normal: "Clase normal", cultural: "Cultural", evaluacion: "Evaluación" };
export interface Lesson {
  id: string; groupId: string; teacherId: string; seq: number; monthIndex: number; week: number; type: LType; evalKind?: "escrito" | "oral" | "ambos" | "práctica"; modality?: Modality; slot?: number; makeupFor?: string; forStudentId?: string;
  date: string; time: string; topic: string; objective: string; description: string; activities: string; deliverables: string; materials: string; status: LStatus;
}
export type AStatus = "presente" | "ausente" | "retardo" | "justificada";
export const ASTATUS: Record<AStatus, string> = { presente: "Presente", ausente: "Ausente", retardo: "Retardo", justificada: "Falta justificada" };
