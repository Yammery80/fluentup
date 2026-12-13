import { jsPDF } from "jspdf";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { formatMXN, formatDate } from "../../lib/money";
import { loadLogo } from "../reports/reportPdf";
import { CONCEPT, METHOD, Payment } from "./financeData";

export async function downloadReceiptPdf(p: Payment) {
  const st = (await getDoc(doc(db, "academySettings", "main"))).data() ?? {}; const name: string = st.academyName ?? "Fluent Up Academy";
  const pdf = new jsPDF({ unit: "mm", format: "a5" }); const W = 148, M = 12;
  pdf.setFillColor(3, 37, 102); pdf.rect(0, 0, W, 26, "F"); let x = M;
  const logo = st.logoUrl ? await loadLogo(st.logoUrl) : null; if (logo) { pdf.addImage(logo.data, logo.fmt, M - 2, 3, 20, 20); x = M + 22; }
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(15); pdf.setTextColor(212, 175, 55); pdf.text(name, x, 13);
  pdf.setFontSize(9); pdf.setTextColor(255, 255, 255); pdf.text("RECIBO DE PAGO", x, 19); pdf.text("Folio " + p.folio, W - M, 13, { align: "right" });
  let y = 38;
  const row = (l: string, v: string) => { pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); pdf.setTextColor(3, 37, 102); pdf.text(l, M, y); pdf.setFont("helvetica", "normal"); pdf.setTextColor(30, 30, 30); pdf.text(pdf.splitTextToSize(v || "—", W - M - 48) as string[], 48, y); y += 7; };
  row("Fecha:", formatDate(new Date(p.date + "T00:00:00"))); row("Alumno:", p.studentName); row("Grupo:", p.groupName); row("Concepto:", CONCEPT[p.concept]);
  row("Periodo pagado:", p.periodLabel); row("Método:", METHOD[p.method] + (p.transferRef ? ` · Ref. ${p.transferRef}` : "")); row("Entrega:", p.payerName); row("Recibe:", p.receiverName);
  if (p.notes) row("Observaciones:", p.notes);
  y += 4; pdf.setFillColor(245, 247, 250); pdf.roundedRect(M, y, W - 2 * M, 18, 2, 2, "F");
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(10); pdf.setTextColor(3, 37, 102); pdf.text("TOTAL PAGADO", M + 4, y + 11); pdf.setFontSize(16); pdf.text(formatMXN(p.amountCents), W - M - 4, y + 12, { align: "right" });
  pdf.setDrawColor(150); pdf.line(M, 185, 62, 185); pdf.line(W - 62, 185, W - M, 185); pdf.setFontSize(8); pdf.setTextColor(90, 90, 90);
  pdf.text("Recibió", 37, 190, { align: "center" }); pdf.text("Entregó", W - 37, 190, { align: "center" });
  if (p.status === "cancelado") { pdf.setTextColor(200, 30, 30); pdf.setFontSize(40); pdf.text("CANCELADO", W / 2, 120, { align: "center", angle: 25 }); }
  pdf.save(`Recibo-${p.folio}.pdf`);
}
