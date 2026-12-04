// Report → PDF (A4), with the six sections, the NRC table and the sources.
import { BUCKETS, fmt, type Bucket, type Report } from "./analyze";
import { PdfWriter, wrap, type RGB } from "./pdf/writer";

const W = 595, H = 842, M = 48, BODY = W - 2 * M;
const INK: RGB = [28, 28, 28], GREY: RGB = [110, 110, 110], LINE: RGB = [210, 210, 210];
const COLOR: Record<Bucket, RGB> = {
  errado: [192, 57, 43], falta: [211, 84, 0], ajustar: [41, 98, 155],
  irrelevante: [120, 120, 120], semEfeito: [142, 68, 173], correto: [39, 132, 74],
};
const STATUS: Record<string, [string, RGB]> = { falta: ["falta", COLOR.falta], ok: ["ok", COLOR.correto], teto: ["acima do teto", COLOR.errado] };
export const CREDIT = "Renato Ferreira Zanóbia, Médico Veterinário, CRMV/SP 22.971, da Z-Horse Nutrição LTDA.";

export function reportPdf(r: Report, date = new Date()): Uint8Array {
  const pdf = new PdfWriter(W, H, { title: `Auditoria de rótulo: ${r.product}`, author: CREDIT });
  let y = 0;
  const page = () => { pdf.addPage(); y = M; };
  const room = (h: number) => { if (y + h > H - M) page(); };
  const para = (s: string, o: { size?: number; bold?: boolean; color?: RGB; indent?: number; gap?: number } = {}) => {
    const size = o.size ?? 10, x = M + (o.indent ?? 0), lh = size * 1.35;
    for (const line of wrap(s, BODY - (o.indent ?? 0), size, o.bold)) {
      room(lh);
      pdf.text(x, y + size, line, { size, bold: o.bold, color: o.color ?? INK });
      y += lh;
    }
    y += o.gap ?? 0;
  };
  const heading = (s: string, color: RGB = INK) => {
    room(40); y += 10;
    pdf.text(M, y + 13, s, { size: 13, bold: true, color });
    y += 20; pdf.line(M, y, W - M, y, { color: LINE, width: 0.5 }); y += 6;
  };

  page();
  para("Auditoria de rótulo", { size: 9, color: GREY });
  para(r.product, { size: 18, bold: true, gap: 4 });
  para(`Emitido em ${date.toLocaleDateString("pt-BR")}. ${CREDIT}`, { size: 9, color: GREY, gap: 6 });

  if (r.outOfScope) { para(r.outOfScope); return pdf.build(); }
  para(`Categoria NRC: ${r.ctxLabel}. Consumo de matéria seca: ${fmt(r.dmKg!)} kg/dia. Dose do rótulo tomada como a dose diária.`, { size: 10, gap: 4 });

  if (r.nutrients.length) {
    heading("Nutrientes do NRC na dose do rótulo");
    const cols = [["Nutriente", 0], ["Exigência", 120], ["Feno base", 190], ["Suplemento", 260], ["Total", 330], ["Teto", 395], ["Situação", 450]] as const;
    room(16);
    for (const [t, x] of cols) pdf.text(M + x, y + 9, t, { size: 8.5, bold: true, color: GREY });
    y += 15;
    for (const n of r.nutrients) {
      room(15);
      const u = (v: number | null) => (v == null ? "sem dado" : `${fmt(v)} ${n.unit}`);
      const [st, c] = n.status === "falta" && n.forage == null ? ["sem dado", GREY] : STATUS[n.status];
      [n.label, u(n.requirement), u(n.forage), u(n.supplement), u(n.total), u(n.ceiling)].forEach((t, i) =>
        pdf.text(M + cols[i][1], y + 9, t, { size: 9 }));
      pdf.circle(M + 453, y + 6, 3, c);
      pdf.text(M + 460, y + 9, st, { size: 9, color: c, bold: true });
      y += 15;
    }
    for (const q of r.ratios) para(`${q.name}: ${fmt(q.value)}:1 (${q.note})`, { size: 9, color: GREY });
  }

  for (const b of Object.keys(BUCKETS) as Bucket[]) {
    const fs = r.findings.filter((f) => f.bucket === b);
    if (!fs.length) continue;
    heading(`${BUCKETS[b]} (${fs.length})`, COLOR[b]);
    for (const f of fs) {
      room(14);
      pdf.circle(M + 3, y + 6.5, 2.2, COLOR[b]);
      para(f.text, { indent: 12, gap: 1 });
      if (f.note) para(`Segurança: ${f.note}`, { indent: 12, size: 8.5, color: GREY, gap: 1 });
      if (f.extrapolation) para(`Extrapolação: ${f.extrapolation}`, { indent: 12, size: 8.5, color: GREY, gap: 1 });
      if (f.refs?.length) para(`Fonte: ${f.refs.join("; ")}`, { indent: 12, size: 8, color: GREY });
      y += 5;
    }
  }

  heading("Fontes");
  r.sources.forEach((s, i) => para(`${i + 1}. ${s}`, { size: 8.5, gap: 2 }));

  pdf.pages.forEach((_, i) => pdf.text(W - M, H - 24, `${r.product} · página ${i + 1} de ${pdf.pages.length}`, { size: 8, color: GREY, align: "right" }, i));
  return pdf.build();
}
