export type RStatus = "borrador" | "revision" | "aprobado" | "devuelto";
export const RSTATUS: Record<RStatus, string> = { borrador: "Borrador", revision: "En revisión", aprobado: "Aprobado", devuelto: "Devuelto con comentarios" };
export interface Report {
  id: string; studentId: string; studentName: string; teacherName: string; groupName: string; programName: string; monthIndex: number;
  topics: string; attendancePct: number | null; writtenScore: number | null; oralScore: number | null; monthlyScore: number | null; singleEval?: boolean; progressPct: number;
  strengths: string; improvements: string; recommendations: string; comments: string; status: RStatus; reviewNote?: string;
}
export const rid = (m: number) => "m" + String(m).padStart(2, "0");
