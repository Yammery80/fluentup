import { jsPDF } from "jspdf";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate } from "../../lib/money";
import { Report } from "./reportData";

// El logo vive en Storage: para incrustarlo, el bucket necesita CORS (ver README). Si falla, el PDF sale sin logo.
export async function loadLogo(url: string): Promise<{ data: string; fmt: "PNG" | "JPEG" } | null> {
  try {
    const blob = await (await fetch(url)).blob();
    const fmt = blob.type.includes("png") ? "PNG" : blob.type.includes("jpeg") || blob.type.includes("jpg") ? "JPEG" : null;
    if (!fmt) return null;
    const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(blob); });
    return { data, fmt };
  } catch { return null; }
}

export async function downloadReportPdf(r: Report) {
  const st = (await getDoc(doc(db, "academySettings", "main"))).data() ?? {};
  const name: string = st.academyName ?? "Fluent Up Academy";
  const pdf = new jsPDF({ unit: "mm", format: "a4" }); const W = 210, M = 15;
  pdf.setFillColor(3, 37, 102); pdf.rect(0, 0, W, 30, "F");
  let x = M; const logo = st.logoUrl ? await loadLogo(st.logoUrl) : null;
  if (logo) { pdf.addImage(logo.data, logo.fmt, M - 2, 4, 22, 22); x = M + 24; }
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(18); pdf.setTextColor(212, 175, 55); pdf.text(name, x, 15);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(255, 255, 255); pdf.text(`Reporte mensual de progreso · Mes ${r.monthIndex}`, x, 22);

  let y = 42;
  const need = (h: number) => { if (y + h > 280) { pdf.addPage(); y = 20; } };
  const row = (label: string, value: string) => { need(7); pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.setTextColor(3, 37, 102); pdf.text(label, M, y);
    pdf.setFont("helvetica", "normal"); pdf.setTextColor(30, 30, 30); pdf.text(value, M + 45, y); y += 6.5; };
  const block = (title: string, body: string) => { const lines = pdf.splitTextToSize(body || "—", W - 2 * M) as string[]; need(10 + lines.length * 5);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.setTextColor(3, 37, 102); pdf.text(title, M, y); y += 5.5;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(30, 30, 30);
    lines.forEach(l => { pdf.text(l, M, y); y += 5; }); y += 4; };
  const sc = (n: number | null) => n === null || n === undefined ? "—" : n.toFixed(1);

  row("Estudiante:", r.studentName); row("Maestro:", r.teacherName); row("Programa:", `${r.programName} · ${r.groupName}`);
  row("Asistencia:", r.attendancePct === null ? "—" : r.attendancePct + "%"); row("Progreso anual:", r.progressPct + "%");
  if (r.singleEval) row("Evaluación del mes:", sc(r.writtenScore)); else { row("Examen escrito:", sc(r.writtenScore)); row("Examen oral:", sc(r.oralScore)); row("Calificación mensual:", sc(r.monthlyScore)); }
  y += 3;
  block("Temas estudiados", r.topics); block("Fortalezas", r.strengths); block("Áreas de mejora", r.improvements);
  block("Recomendaciones", r.recommendations); block("Comentarios del maestro", r.comments);
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { pdf.setPage(i); pdf.setFontSize(8); pdf.setTextColor(120, 120, 120); pdf.text(`${name} · Generado el ${formatDate(new Date())} · Página ${i} de ${pages}`, M, 290); }
  pdf.save(`Reporte-${r.studentName.replace(/\s+/g, "_")}-mes${r.monthIndex}.pdf`);
}
