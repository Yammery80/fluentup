import { jsPDF } from "jspdf";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatDate, formatMXN } from "../../lib/money";
import { loadLogo } from "../reports/reportPdf";
import { CSTATUS, Closing, closingRows, downloadCsv } from "./financeData";

const d = (iso: string) => formatDate(new Date(iso + "T00:00:00"));
export function closingCsv(c: Closing) {
  downloadCsv(`corte-${c.folio}.csv`, ["Corte", "Tipo", "Periodo", "Estado", "Concepto", "Monto MXN"],
    closingRows(c.figures).filter(r => r[1] !== null).map(r => [c.folio, c.type, `${c.periodStart} a ${c.periodEnd}`, CSTATUS[c.status], r[0].trim(), ((r[1] as number) / 100).toFixed(2)]));
}
export async function closingPdf(c: Closing) {
  const st = (await getDoc(doc(db, "academySettings", "main"))).data() ?? {}; const name: string = st.academyName ?? "Fluent Up Academy";
  const pdf = new jsPDF({ unit: "mm", format: "a4" }); const W = 210, M = 15;
  pdf.setFillColor(3, 37, 102); pdf.rect(0, 0, W, 30, "F"); let x = M;
  const logo = st.logoUrl ? await loadLogo(st.logoUrl) : null; if (logo) { pdf.addImage(logo.data, logo.fmt, M - 2, 4, 22, 22); x = M + 24; }
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(18); pdf.setTextColor(212, 175, 55); pdf.text(name, x, 15);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(255, 255, 255); pdf.text(`Corte de caja ${c.type} · ${c.folio}`, x, 22);
  let y = 40; pdf.setTextColor(30, 30, 30); pdf.setFontSize(10);
  pdf.text(`Periodo: ${d(c.periodStart)} al ${d(c.periodEnd)}   ·   Estado: ${CSTATUS[c.status]}   ·   Cajas: efectivo y banco/transferencias`, M, y); y += 9;
  closingRows(c.figures).forEach(([label, v, bold]) => {
    if (y > 275) { pdf.addPage(); y = 20; }
    if (v === null) { y += 2; pdf.setFont("helvetica", "bold"); pdf.setTextColor(3, 37, 102); pdf.text(label, M, y); y += 6; return; }
    pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setTextColor(30, 30, 30);
    if (bold) { pdf.setFillColor(245, 247, 250); pdf.rect(M - 2, y - 4.5, W - 2 * M + 4, 7, "F"); }
    pdf.text(label.replace(/^ +/, ""), M + (label.length - label.trimStart().length) * 1.2, y); pdf.text(formatMXN(v), W - M, y, { align: "right" }); y += 6;
  });
  if (c.notes) { y += 4; pdf.setFont("helvetica", "italic"); pdf.text(pdf.splitTextToSize("Notas: " + c.notes, W - 2 * M) as string[], M, y); }
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(120, 120, 120); pdf.text(`${name} · Generado el ${formatDate(new Date())}`, M, 290);
  pdf.save(`Corte-${c.folio}.pdf`);
}
