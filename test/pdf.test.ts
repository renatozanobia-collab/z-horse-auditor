import { expect, test } from "bun:test";
import labelsJson from "../fixtures/labels.json";
import { analyze, type Label } from "../src/analyze";
import { reportPdf } from "../src/pdf";

test("the PDF is well formed: every xref offset points at its object", () => {
  const label = (labelsJson as unknown as Label[]).find((l) => l.name.includes("Pré-Prova"))!;
  const s = new TextDecoder("latin1").decode(reportPdf(analyze(label))); // one char per byte, so offsets match
  expect(s.startsWith("%PDF-1.4")).toBe(true);
  const xref = Number(s.match(/startxref\n(\d+)/)![1]);
  const offsets = s.slice(xref).match(/^\d{10} 00000 n $/gm)!.map((l) => Number(l.slice(0, 10)));
  expect(offsets.length).toBeGreaterThan(6);
  offsets.forEach((o, i) => expect(s.startsWith(`${i + 1} 0 obj`, o)).toBe(true));
});
