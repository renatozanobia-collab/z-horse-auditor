// Gerador de PDF próprio, sem dependências: páginas, texto (Helvetica, codificação WinAnsi, com os
// acentos do português), linhas e círculos. Coordenadas com origem no canto
// superior esquerdo, em pontos (1/72 pol.). Escrito para os relatórios; não é um PDF de uso geral.
import { HELVETICA, HELVETICA_BOLD } from "./metrics";
const APP_NAME = "Z-Horse Auditor";

export type RGB = readonly [number, number, number];
export interface TextOpts { size?: number; bold?: boolean; color?: RGB; align?: "left" | "right" | "center" }
export interface StrokeOpts { color?: RGB; width?: number; dash?: number[] }

// Unicode → WinAnsi (cp1252) nas posições 0x80–0x9F; 0xA0–0xFF coincidem com o Latin-1.
const HIGH: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89,
  0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95,
  0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
  0x2212: 0x2d, 0x2009: 0x20, 0x202f: 0x20, 0x00a0: 0x20,
};
/** Texto → bytes WinAnsi. O que a fonte padrão não tem (emoji, outros alfabetos) é omitido. */
export function winAnsi(s: string): number[] {
  const out: number[] = [];
  for (const ch of s.normalize("NFC")) {
    const cp = ch.codePointAt(0)!;
    if (cp < 0x20) { out.push(0x20); continue; }
    if (cp < 0x7f) { out.push(cp); continue; }
    if (HIGH[cp] !== undefined) { out.push(HIGH[cp]); continue; }
    if (cp >= 0xa0 && cp <= 0xff) { out.push(cp); continue; }
    const base = ch.normalize("NFD").codePointAt(0)!;           // letra com acento rara → letra sem acento
    if (base < 0x7f && base >= 0x20) out.push(base);
  }
  // sem espaços duplos onde algo foi omitido
  return out.filter((c, i) => !(c === 0x20 && out[i - 1] === 0x20));
}
export function textWidth(s: string, size: number, bold = false) {
  const w = bold ? HELVETICA_BOLD : HELVETICA;
  return winAnsi(s).reduce((a, c) => a + (w[c] || 556), 0) * size / 1000;
}
/** Corta o texto para caber na largura, com reticências. */
export function fit(s: string, max: number, size: number, bold = false) {
  if (textWidth(s, size, bold) <= max) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (textWidth(s.slice(0, m) + "…", size, bold) <= max) lo = m; else hi = m - 1; }
  return s.slice(0, lo).trimEnd() + "…";
}
/** Quebra em linhas que caibam na largura (palavras longas demais são cortadas). */
export function wrap(s: string, max: number, size: number, bold = false): string[] {
  const lines: string[] = [];
  for (const para of s.split(/\n/)) {
    let cur = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (textWidth(next, size, bold) <= max) { cur = next; continue; }
      if (cur) lines.push(cur);
      cur = textWidth(word, size, bold) <= max ? word : fit(word, max, size, bold);
    }
    lines.push(cur);
  }
  return lines;
}

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const rgb = (c: RGB) => c.map((v) => n(v / 255)).join(" ");
function pdfString(bytes: number[]) {
  let s = "(";
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) s += "\\" + String.fromCharCode(b);
    else if (b < 0x20 || b > 0x7e) s += "\\" + b.toString(8).padStart(3, "0");
    else s += String.fromCharCode(b);
  }
  return s + ")";
}
/** Texto para o dicionário de informações (UTF-16BE, aceita qualquer caractere). */
function infoString(s: string) {
  let hex = "FEFF";
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase();
  return `<${hex}>`;
}

export class PdfWriter {
  readonly pages: string[][] = [];
  constructor(readonly W: number, readonly H: number, private meta: { title: string; author?: string; lang?: string }) {}

  addPage() { this.pages.push([]); return this.pages.length - 1; }
  private op(s: string, page = this.pages.length - 1) { this.pages[page].push(s); }
  private Y(y: number) { return this.H - y; }

  text(x: number, y: number, s: string, o: TextOpts = {}, page?: number) {
    const size = o.size ?? 10, bytes = winAnsi(s);
    if (!bytes.length) return;
    const w = textWidth(s, size, o.bold);
    const x0 = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
    this.op(`BT /${o.bold ? "F2" : "F1"} ${n(size)} Tf ${rgb(o.color ?? [0, 0, 0])} rg ${n(x0)} ${n(this.Y(y))} Td ${pdfString(bytes)} Tj ET`, page);
  }
  line(x1: number, y1: number, x2: number, y2: number, o: StrokeOpts = {}, page?: number) {
    this.polyline([[x1, y1], [x2, y2]], o, page);
  }
  polyline(pts: [number, number][], o: StrokeOpts = {}, page?: number) {
    if (pts.length < 2) return;
    const path = pts.map(([x, y], i) => `${n(x)} ${n(this.Y(y))} ${i ? "l" : "m"}`).join(" ");
    this.op(`q ${rgb(o.color ?? [0, 0, 0])} RG ${n(o.width ?? 1)} w 1 J 1 j [${(o.dash ?? []).map(n).join(" ")}] 0 d ${path} S Q`, page);
  }
  circle(cx: number, cy: number, r: number, fill: RGB) {
    const k = 0.5523 * r, y = this.Y(cy);
    this.op(`q ${rgb(fill)} rg ${n(cx + r)} ${n(y)} m ${n(cx + r)} ${n(y + k)} ${n(cx + k)} ${n(y + r)} ${n(cx)} ${n(y + r)} c `
      + `${n(cx - k)} ${n(y + r)} ${n(cx - r)} ${n(y + k)} ${n(cx - r)} ${n(y)} c ${n(cx - r)} ${n(y - k)} ${n(cx - k)} ${n(y - r)} ${n(cx)} ${n(y - r)} c `
      + `${n(cx + k)} ${n(y - r)} ${n(cx + r)} ${n(y - k)} ${n(cx + r)} ${n(y)} c f Q`);
  }

  build(): Uint8Array {
    const enc = new TextEncoder();
    const chunks: Uint8Array[] = []; let size = 0;
    const push = (b: Uint8Array | string) => { const u = typeof b === "string" ? enc.encode(b) : b; chunks.push(u); size += u.length; };
    const offsets: number[] = [];
    const obj = (id: number, body: string | (() => void)) => {
      offsets[id] = size; push(`${id} 0 obj\n`);
      typeof body === "string" ? push(body) : body();
      push("\nendobj\n");
    };
    // 1 catálogo, 2 páginas, 3 e 4 fontes, 5 recursos, 6 info, depois páginas+conteúdo
    const firstPage = 7;
    const pageIds = this.pages.map((_, i) => firstPage + i * 2);
    push("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    obj(1, `<< /Type /Catalog /Pages 2 0 R /Lang ${infoString(this.meta.lang ?? "pt-BR")} /ViewerPreferences << /DisplayDocTitle true >> >>`);
    obj(2, `<< /Type /Pages /Count ${this.pages.length} /Kids [${pageIds.map((i) => `${i} 0 R`).join(" ")}] >>`);
    obj(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    obj(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    obj(5, "<< /Font << /F1 3 0 R /F2 4 0 R >> /ProcSet [/PDF /Text] >>");
    const d = new Date(), p2 = (v: number) => String(v).padStart(2, "0");
    obj(6, `<< /Title ${infoString(this.meta.title)} /Author ${infoString(this.meta.author ?? "")} /Producer ${infoString(APP_NAME)} `
      + `/CreationDate (D:${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z) >>`);
    this.pages.forEach((ops, i) => {
      const content = enc.encode(ops.join("\n"));
      obj(pageIds[i], `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(this.W)} ${n(this.H)}] /Resources 5 0 R /Contents ${pageIds[i] + 1} 0 R >>`);
      obj(pageIds[i] + 1, () => { push(`<< /Length ${content.length} >>\nstream\n`); push(content); push("\nendstream"); });
    });
    const xref = size, count = firstPage + this.pages.length * 2;
    push(`xref\n0 ${count}\n0000000000 65535 f \n`);
    for (let i = 1; i < count; i++) push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(size); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
    return out;
  }
}
