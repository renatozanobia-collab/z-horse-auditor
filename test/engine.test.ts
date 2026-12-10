import { describe, expect, test } from "bun:test";
import labelsJson from "../fixtures/labels.json";
import { analyze, matchActive, nutrientOf, qty, recognize, studyRef, type Bucket, type Label } from "../src/analyze";
import { bodyWeight, requirements } from "../src/nrc";

const labels = labelsJson as unknown as Label[];
const byName = (n: string) => labels.find((l) => l.name.includes(n))!;
const texts = (n: string, b: Bucket) => analyze(byName(n)).findings.filter((f) => f.bucket === b).map((f) => f.text).join("\n");

describe("NRC 2007 requirements (checked against the NRC 2007 tables, 500 kg)", () => {
  test("maintenance, average", () => {
    const r = requirements({ cat: "maintenance", bw: 500 });
    expect(r.de).toBeCloseTo(16.65, 2);
    expect(r.cp).toBeCloseTo(630, 0);
    expect(r.ca).toBe(20);
    expect(r.p).toBe(14);
    expect(r.cu).toBe(100);
    expect(r.zn).toBe(400);
    expect(r.se).toBe(1);
    expect(r.vitE).toBe(500);
  });
  test("moderate exercise", () => {
    const r = requirements({ cat: "exercise", work: "moderate", bw: 500 });
    expect(r.de).toBeCloseTo(23.3, 1);
    expect(r.cp).toBeCloseTo(768, 0);
    expect(r.na).toBeCloseTo(17.75, 2); // table: 17.8
    expect(r.cl).toBeCloseTo(53.25, 2); // table: 53.3
  });
  test("lactation, month 1", () => {
    const r = requirements({ cat: "lactation", month: 1, bw: 500 });
    expect(r.de).toBeCloseTo(31.7, 1);
    expect(r.cp).toBeCloseTo(1535, 0);
    expect(r.ca).toBeCloseTo(59.1, 1);
    expect(r.p).toBeCloseTo(38.3, 1);
  });
  test("growing, 12 months, mature 500 kg", () => {
    const c = { cat: "growing", ageMonths: 12, matureBw: 500 } as const;
    expect(bodyWeight(c)).toBeCloseTo(321, 0);
    expect(requirements(c).de).toBeCloseTo(18.8, 1);
  });
});

describe("ingredient reading", () => {
  test("salts become elements", () => {
    expect(nutrientOf("Magnésio citrato")).toEqual({ n: "mg", f: 0.162, salt: true });
    expect(nutrientOf("Lisina HCl")?.f).toBe(0.8);
    expect(nutrientOf("Cloreto")?.n).toBe("cl");
    expect(nutrientOf("Algas marinhas calcáreas (Lithothamnium calcio)")).toBeNull();
  });
  test("aliases respect word edges", () => {
    expect(matchActive("Vitamina B12")?.id).toBe("vitamina-b12");
    expect(matchActive("Tiamina (B1)")?.id).toBe("tiamina-calmante");
    expect(matchActive("Ômega-3 EPA/DHA")?.id).toBe("omega-3");
    expect(matchActive("DHA de microalga")?.id).toBe("dha-garanhao");
    expect(matchActive("Dimetilglicina (DMG)")?.id).toBe("dmg");
  });
  test("market inventory status (recognize)", () => {
    expect(recognize("Biotina")).toEqual({ status: "ficha", entry: "biotina" });
    expect(recognize("Citrato de magnésio")).toEqual({ status: "ficha", entry: "magnesio-calmante" });
    expect(recognize("Cloro").status).toBe("nutriente");
    expect(recognize("Maltodextrina").status).toBe("aditivo");
    expect(recognize("Sorbato de potássio")).toEqual({ status: "aditivo", entry: "sorbato-potassio" });
    expect(recognize("Ácido pantotênico (B5)")).toEqual({ status: "ficha", entry: "acido-pantotenico" });
    expect(recognize("Dióxido de silício")).toEqual({ status: "aditivo", entry: "dioxido-silicio" });
    expect(recognize("Silício (ácido ortosilícico)")).toEqual({ status: "ficha", entry: "silicio" });
    expect(recognize("Espirulina").status).toBe("sem ficha");
  });
});

describe("the 18 labels", () => {
  test("every equine label analyses without error; bovine is out of scope", () => {
    for (const l of labels) {
      const r = analyze(l);
      if (l.species === "bovino") expect(r.outOfScope).toContain("fora do escopo");
      else expect(r.findings.length).toBeGreaterThan(0);
    }
  });

  // story 3: MAPA rules
  test("Pré-Prova: wrong CRMV and a fixed QSP", () => {
    expect(texts("Pré-Prova", "errado")).toContain("CRMV-SP 22.971");
    expect(texts("Pré-Prova", "errado")).toContain("QSP não leva quantidade fixa");
  });
  test("Litho Sacc: calcium needs minimum and maximum", () =>
    expect(texts("Litho", "errado")).toContain("mínima e máxima"));
  test("Respire: vitamin E in grams", () => expect(texts("Respire", "errado")).toContain("se declaram em UI"));
  test("Halter: trace without number, enzymes by weight", () => {
    expect(texts("Halter", "errado")).toContain('garantia sem número ("traço")');
    expect(texts("Halter", "errado")).toContain("atividade (U/kg)");
  });
  test("Reprodutora and Immune Paste: no quantities", () => {
    expect(texts("Reprodutora", "errado")).toContain("sem quantidade");
    expect(texts("Immune", "errado")).toContain("sem quantidade");
  });
  test("claims and artwork naming absent actives", () => {
    expect(texts("Gut Recovery", "errado")).toContain("butirato");
    expect(texts("Gut Recovery", "errado")).toContain("27%");
    expect(texts("Vencedor", "errado")).toContain("Nucleotídeos");
    expect(texts("Potrillo", "errado")).toContain("cadeia ramificada");
    expect(texts("Keratin", "errado")).toContain("pectina-lecitina");
    expect(texts("Pasta Aguda", "errado")).toContain("L-Citrulina");
    expect(texts("Reprodutora", "errado")).not.toContain("DHA para garanhão");
    expect(texts("Padrillo", "errado")).not.toContain("Selênio orgânico");
  });
  test("forbidden claim terms", () => expect(texts("Pasta Calmante", "errado")).toContain("ação imunológica"));

  // story 4: irrelevant and no effect, with reference
  test("Gastric Shield: pectin-lecithin far below the tested dose", () => {
    const f = analyze(byName("Gastric")).findings.find((x) => x.bucket === "irrelevante" && x.item?.includes("pectina"))!;
    expect(f.text).toContain("250 g");
    expect(f.refs?.some((r) => r.includes("PMID"))).toBe(true);
  });
  test("Eletrovit: calcium and magnesium are irrelevant; chloride closes", () => {
    expect(texts("Eletrovit", "irrelevante")).toContain("Cálcio");
    expect(texts("Eletrovit", "irrelevante")).toContain("Magnésio");
    expect(texts("Eletrovit", "correto")).toContain("Cloro fecha");
  });
  test("Halter: 20 g of fat is about 1% of the energy requirement", () =>
    expect(texts("Halter", "irrelevante")).toContain("Energia digestível"));
  test("Pasta Aguda: tryptophan and the cited Noble study", () => {
    expect(texts("Pasta Aguda", "semEfeito")).toContain("L-Triptofano");
    expect(texts("Pasta Aguda", "semEfeito")).toContain("nenhum efeito no comportamento");
    expect(texts("Pasta Aguda", "ajustar")).toContain("2008, não de 2007");
  });
  test("Pré-Prova: beta-alanine far below 150 g", () => expect(texts("Pré-Prova", "irrelevante")).toContain("150 g"));

  // story 5: adjustment
  test("Pré-Prova: new dose for beta-alanine", () =>
    expect(texts("Pré-Prova", "ajustar")).toContain("Beta-Alanina: subir de 6 g para 150 g"));

  test("correct items", () => {
    expect(texts("Keratin", "correto")).toContain("Biotina");
    expect(texts("Pasta Calmante", "correto")).toContain("Ashwagandha");
    expect(texts("Articular", "correto")).toContain("UC-II");
  });
});

describe("ceiling and adjustment", () => {
  const base: Label = {
    name: "Teste Se", species: "equino", category: "equino adulto (500 kg)", doseG: 50, basis: "dose",
    items: [{ name: "Selênio", amount: 30, unit: "mg" }], qualitative: [], claims: [],
  };
  test("selenium above the NRC ceiling", () => {
    const r = analyze(base);
    expect(r.nutrients.find((n) => n.key === "se")!.status).toBe("teto");
    expect(r.findings.some((f) => f.bucket === "ajustar" && f.text.includes("no máximo 20,1 mg"))).toBe(true);
  });
  test("a below-dose active is raised, but not past the nutrient ceiling", () => {
    // Tiny diet (0.3 kg DM) so the Mg ceiling (8 g/kg DM ≈ 2.4 g) bites before the tested 12.1 g of citrate.
    const items = [{ name: "Magnésio citrato", amount: 5, unit: "g" }, { name: "Magnésio", amount: 1.5, unit: "g" }];
    const r = analyze({ ...base, items }, { cat: "maintenance", bw: 500, intakePct: 0.05 });
    const adj = r.findings.find((f) => f.bucket === "ajustar" && f.text.startsWith("Magnésio citrato"))!.text;
    expect(adj).toContain("limitado pelo teto de magnésio");
    expect(adj).not.toContain("12,1 g por dia");
  });
});

describe("label variations seen in other brands", () => {
  const base: Label = { name: "T", species: "equino", category: "equino adulto (500 kg)", doseG: 50, basis: "dose", items: [], qualitative: [], claims: [] };
  const all = (l: Label) => analyze(l).findings.map((f) => f.text).join("\n");
  test('"Equinos" is in scope', () => expect(analyze({ ...base, species: "Equinos" }).outOfScope).toBeUndefined());
  test("%, mL and UFC/g are read as amounts", () => {
    expect(all({ ...base, items: [{ name: "Beta-alanina", amount: 12, unit: "%" }] })).toContain("subir de 6 g");
    expect(all({ ...base, items: [{ name: "Beta-alanina", amount: 6, unit: "mL" }] })).toContain("subir de 6 g");
    expect(all({ ...base, items: [{ name: "Saccharomyces cerevisiae", amount: 1e8, unit: "UFC/g" }] })).toContain("5 × 10⁹ UFC");
  });
  test("an unknown unit is named, not called missing", () => {
    const t = all({ ...base, items: [{ name: "Beta-alanina", amount: 6, unit: "colheres" }] });
    expect(t).toContain('unidade "colheres" não reconhecida');
    expect(t).not.toContain("sem quantidade");
  });
  test("four-digit weight in the category", () => expect(analyze({ ...base, category: "tração (1000 kg)" }).bw).toBe(1000));
  test("zero UFC prints as zero", () => expect(qty(0, "UFC")).toBe("0 UFC"));
});

describe("evidence after the Vencedor dossier check (2026-12-03)", () => {
  test("the product picks the stallion, mare and hoof entries", () => {
    expect(matchActive("Coenzima Q10")?.id).toBe("coq10");
    expect(matchActive("Coenzima Q10 Ubiquinol", "Padrillo garanhões em reprodução")?.id).toBe("coq10-garanhao");
    expect(matchActive("Beta-1,3/1,6 glucanas", "equinos (inclui gestação e lactação)")?.id).toBe("beta-glucano-egua");
    expect(matchActive("β-glucano 1,3-1,6 de levedura", "equinos atletas")?.id).toBe("beta-glucano");
    expect(matchActive("β-glucanos", "potros em crescimento; melhora a digestão")?.id).toBe("beta-glucano");
    expect(matchActive("DL-Metionina")?.id).toBe("metionina");
    expect(matchActive("DL-Metionina", "Keratin")?.id).toBe("metionina-casco");
  });
  test("worldwide review: mare and stallion entries (2026-12-03)", () => {
    expect(matchActive("L-Citrulina", "éguas em lactação")?.id).toBe("citrulina-egua");
    expect(matchActive("L-Citrulina", "atletas")?.id).toBe("citrulina");
    expect(matchActive("L-Carnitina", "garanhões")?.id).toBe("carnitina-garanhao");
    expect(matchActive("BCAA", "matrizes")?.id).toBe("bcaa-egua");
  });
  test("Vencedor", () => {
    const sem = texts("Vencedor", "semEfeito"), ok = texts("Vencedor", "correto");
    expect(sem).toContain("Coenzima Q10: evidência fraca");
    expect(sem).toContain("L-Carnitina: evidência fraca");
    expect(sem).toContain("Rivero 2002");
    expect(sem).toContain("15 g/dia por 5 meses");
    expect(sem).not.toContain("casco");
    expect(ok).toContain("Dimetilglicina (DMG): 3,6 g por dia atinge a dose testada de 3 g");
    expect(ok).toContain("atinge a dose testada de 2 g (28 dias");
    expect(ok).not.toContain("Coenzima Q10");
    expect(texts("Vencedor", "ajustar")).toContain("L-Glutamina: subir de 10 g para 15 g");
  });
});

describe("label names that had no entry (2026-12-04)", () => {
  const NAMES = ["Ácido aspártico", "Ácido glutâmico", "Alanina", "Betaglucana", "Cistina", "Colina", "Creatina", "Cromo", "Fenilalanina",
    "Gama-orizanol", "Histidina", "Ômega 6", "Prolina", "Serina", "Tirosina", "EPA", "Amido de milho",
    "Levedura de cana de açúcar inativada e desidratada", "Levedura de cana de açúcar hidrolisada e desidratada", "Óleo de farelo de arroz bruto",
    "Proteína texturizada de soja", "Acesulfame de potássio", "Aroma de feno grego", "B.H.T (Butilhidroxitolueno)", "Cloreto de colina",
    "Creatina monohidratada", "Complexo zinco aminoácido"];
  const base: Label = { name: "T", species: "equino", category: "equino adulto (500 kg)", doseG: 50, basis: "dose", items: [], qualitative: NAMES, claims: [] };
  test("every one is an active or an additive, never 'sem registro'", () => {
    const f = analyze(base).findings;
    expect(f.filter((x) => x.text.includes("sem registro")).map((x) => x.item)).toEqual([]);
    expect(matchActive("Betaglucana")?.id).toBe("beta-glucano");
    expect(matchActive("EPA")?.id).toBe("omega-3");
    expect(matchActive("Alanina")?.id).not.toBe("beta-alanina");
    expect(nutrientOf("Complexo zinco aminoácido")).toEqual({ n: "zn", f: null, salt: true });
    const noQty = f.find((x) => x.text.startsWith("Os ingredientes ativos aparecem sem quantidade"))!.text;
    expect(noQty).toContain("Creatina");
    expect(noQty).not.toContain("Amido de milho");
    expect(noQty).not.toContain("B.H.T");
  });
  test("an additive is shown as such, and flagged only when the claims name it", () => {
    const one = (claims: string[]) => analyze({ ...base, qualitative: ["Aroma de feno grego"], claims }).findings.find((x) => x.active === "aroma-feno-grego")!;
    expect(one([])).toMatchObject({ bucket: "correto" });
    expect(one([]).text).toContain("aditivo/veículo");
    expect(one(["Feno grego estimula o apetite"]).bucket).toBe("errado");
  });
});

describe("joint label names that had no entry (2026-12-04, round 3)", () => {
  const items = [
    { name: "Glicosamina (mín.)", amount: 15, unit: "g", kind: "min" },
    { name: "Glicosamina (máx.)", amount: 18, unit: "g", kind: "max" },
    { name: "Sulfato de condroitina (mín.)", amount: 3, unit: "g", kind: "min" },
  ];
  const qualitative = ["Hidrocloreto de Glicosamina", "Sulfato de Condroitina", "Glicosídeos de Esteviol", "Corante Caramelo", "Goma Xantana", "Sorbato de Potássio"];
  const label: Label = { name: "T", species: "equino", category: "equino adulto (500 kg)", doseG: 30, basis: "dose", items, qualitative, claims: [] };
  test("every name is recognized and each active gets one evidence finding", () => {
    const f = analyze(label).findings;
    expect(f.filter((x) => x.text.includes("sem registro")).map((x) => x.item)).toEqual([]);
    expect(matchActive("Hidrocloreto de Glicosamina")?.id).toBe("glicosamina");
    expect(matchActive("Sulfato de condroitina (mín.)")?.id).toBe("condroitina");
    expect(matchActive("Aroma de caramelo")?.id).not.toBe("corante-caramelo");
    expect(f.filter((x) => x.active === "glicosamina").map((x) => x.item)).toEqual(["Glicosamina (mín.)"]);
    expect(f.filter((x) => x.active === "condroitina").map((x) => x.item)).toEqual(["Sulfato de condroitina (mín.)"]);
    for (const id of ["glicosideos-esteviol", "corante-caramelo", "goma-xantana", "sorbato-potassio"])
      expect(f.find((x) => x.active === id)?.bucket).toBe("correto");
    expect(f.some((x) => x.text.includes("passa da dose"))).toBe(false); // 15 g + 3 g, the 18 g max line is the same glucosamine
  });
});

describe("evidence review", () => {
  test("a study in another species is flagged in the reference, and findings carry the extrapolation", () => {
    const met = matchActive("DL-Metionina")!;
    const donkey = met.studies.find((s) => s.species)!;
    expect(studyRef(donkey)).toStartWith(`[outra espécie: ${donkey.species}]`);
    const f = analyze(byName("Pasta Calmante")).findings.find((x) => x.active === "ashwagandha")!;
    expect(f.extrapolation).toContain("Índia");
  });
});
