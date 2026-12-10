import db from "../data/evidence.json";
import { type Ctx, type Nutrient, NUTRIENTS, requirements, bodyWeight, dmIntake, FORAGE, MTL, ceiling } from "./nrc";

export type Item = { name: string; amount: number | null; unit: string | null; kind?: string; note?: string };
export type Label = {
  name: string; brand?: string | null; species: string; classification?: string | null; category?: string | null;
  form?: string | null; doseG: number | null; doseUnit?: string | null; doseText?: string | null; basis: "dose" | "kg";
  items: Item[]; qualitative: string[]; claims: string[]; citations?: string[]; packText?: string[];
  mapaReg?: string | null; rtName?: string | null; rtCrmv?: string | null; netContent?: string | null;
};
export type Bucket = "errado" | "falta" | "ajustar" | "irrelevante" | "semEfeito" | "correto";
export const BUCKETS: Record<Bucket, string> = {
  errado: "O que está errado", falta: "O que falta", ajustar: "O que ajustar",
  irrelevante: "O que é irrelevante", semEfeito: "O que não tem efeito", correto: "O que está correto",
};
export type Finding = { bucket: Bucket; text: string; item?: string; note?: string; refs?: string[]; active?: string; extrapolation?: string };
export type NutrientRow = {
  key: Nutrient; label: string; unit: string; requirement: number; forage: number | null;
  supplement: number; total: number; ceiling: number | null; status: "falta" | "ok" | "teto";
};
export type Report = {
  product: string; outOfScope?: string; ctx?: Ctx; ctxLabel?: string; bw?: number; dmKg?: number;
  nutrients: NutrientRow[]; ratios: { name: string; value: number; note: string }[]; findings: Finding[]; sources: string[];
};

type Dose = { perKgBW?: number; perDay?: number; unit: string; duration?: string; note?: string };
type Study = { ref: string; pmid?: string; doi?: string; result: string; species?: string };
export type Active = {
  id: string; name: string; aliases: string[]; context?: string; evidence: string; effectiveDose: Dose | null;
  studies: Study[]; safety?: string; verdict: string; extrapolation?: string;
  kind?: "aditivo"; role?: string; // additive or vehicle: no effect to prove, only legal status and limit
};

export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const ACTIVES = (db as unknown as { actives: Active[] }).actives.map((a) => ({
  a, keys: a.aliases.map(norm), ctx: a.context ? new RegExp(a.context) : null,
}));
const IN15 = "MAPA, IN 15/2009";
const IN22 = "MAPA, IN 22/2009";
const NRC = "NRC (2007) Nutrient Requirements of Horses, 6th ed. National Academies Press";
const RT = { name: "zanobia", crmv: "22971", shown: "CRMV-SP 22.971" };

// An alias must start a word; short aliases and aliases ending in a digit must also end one ("b1" ≠ "b12").
function hit(text: string, alias: string): boolean {
  const strictEnd = alias.length <= 4 || /\d$/.test(alias);
  for (let i = text.indexOf(alias); i >= 0; i = text.indexOf(alias, i + 1)) {
    const before = i === 0 || !/[a-z0-9]/.test(text[i - 1]);
    const end = text[i + alias.length];
    if (before && (!strictEnd || end === undefined || !/[a-z0-9]/.test(end))) return true;
  }
  return false;
}

/** Evidence entry for a label ingredient: the one whose longest alias matches. An entry with a context
 *  (stallion, gestation, hoof) applies only when the product text matches it, and then beats the general one. */
export function matchActive(text: string, product = ""): Active | null {
  const t = norm(text), p = norm(product);
  let best: Active | null = null, score = 0;
  for (const { a, keys, ctx } of ACTIVES) {
    if (ctx && !ctx.test(p)) continue;
    for (const k of keys) {
      const s = k.length + (ctx ? 0.5 : 0);
      if (s > score && hit(t, k)) { best = a; score = s; }
    }
  }
  return best;
}

// Salt or chelate → element. Fractions by mass (stoichiometry); first match wins.
const SALTS: [RegExp, Nutrient, number][] = [
  [/magnesio citrato|citrato de magnesio/, "mg", 0.162],
  [/magnesio bisglicinato|bisglicinato de magnesio/, "mg", 0.141],
  [/hidroxido de magnesio/, "mg", 0.417],
  [/oxido de magnesio/, "mg", 0.603],
  [/carbonato de calcio/, "ca", 0.4],
  [/citrato de calcio/, "ca", 0.211],
  [/cloreto de sodio/, "na", 0.393],
  [/cloreto de potassio/, "k", 0.524],
  [/oxido de zinco/, "zn", 0.803],
  [/sulfato de zinco/, "zn", 0.364],
  [/sulfato de cobre/, "cu", 0.254],
  [/sulfato ferroso|sulfato de ferro/, "fe", 0.201],
  [/lisina hcl|cloridrato de lisina|lisina monocloridrato/, "lys", 0.8],
];
const NUT: [RegExp, Nutrient][] = [
  [/^calcio\b/, "ca"], [/^fosforo\b/, "p"], [/^magnesio\b/, "mg"], [/^potassio\b/, "k"], [/^sodio\b/, "na"],
  [/^(cloreto|cloro)$/, "cl"], [/^enxofre\b/, "s"], [/^cobre\b/, "cu"], [/^zinco\b/, "zn"], [/^manganes\b/, "mn"],
  [/^ferro\b/, "fe"], [/^selenio\b/, "se"], [/^iodo\b/, "i"], [/^cobalto\b/, "co"], [/^(l-)?lisina\b/, "lys"],
  [/^vitamina a\b/, "vitA"], [/^vitamina d3?\b/, "vitD"], [/^vitamina e\b/, "vitE"],
  [/^(tiamina|vitamina b1)\b/, "thiamin"], [/^(riboflavina|vitamina b2)\b/, "riboflavin"], [/^gordura|^oleo vegetal/, "de"],
];
const CHELATE = /quelad|quelat|organic|proteinato|glicinato|aminoacid/;
const MINERAL = new Set<Nutrient>(["ca", "p", "mg", "k", "na", "cl", "s", "co", "cu", "i", "fe", "mn", "zn", "se"]);
const EXCIPIENT = /qsp|veiculo|^base\b|melac|melass|dextrose|aromatizante|dioxido de silicio|soro de leite|glicerin|maltodextrina|sucralose|\bbht\b|bioadesivo|^gordura/;
const GUARANTEE = /^(umidade|materia mineral|materia seca|total de ativos|proteina bruta|extrato etereo|fibra)/;
const FORBIDDEN = /imunolog|imunidade|\bcura|tratamento|\btrata|anti-?inflamat|antibiot|previne|prevencao|colica|ulcera|laminite|anemia|artrite|artrose|doenca/;
const FORMS = new Set(["quelados", "selenio-organico", "vitamina-e-natural", "magnesio-calmante", "tiamina-calmante", "ferro-hematinico"]);
const UNPROVABLE = /unic[oa] no mercado|mais complet[oa] do mercado|o melhor|garantid/;

export function nutrientOf(name: string): { n: Nutrient; f: number | null; salt: boolean } | null {
  const t = norm(name).replace(/^complexo /, ""); // "Complexo zinco aminoácido" is zinc
  for (const [re, n, f] of SALTS) if (re.test(t)) return { n, f, salt: true };
  for (const [re, n] of NUT) if (re.test(t)) return { n, f: null, salt: CHELATE.test(t) };
  return null;
}

export type Recognized = { status: "ficha" | "aditivo" | "nutriente" | "sem ficha"; entry?: string };
/** What the analysis does with an ingredient name: its evidence entry, an additive or vehicle, an NRC nutrient, or "sem registro". */
export function recognize(name: string): Recognized {
  const a = matchActive(name), t = norm(name);
  if (a) return { status: a.kind === "aditivo" ? "aditivo" : "ficha", entry: a.id };
  if (nutrientOf(name)) return { status: "nutriente" };
  return EXCIPIENT.test(t) || GUARANTEE.test(t) ? { status: "aditivo" } : { status: "sem ficha" };
}

type Qty = { v: number; u: "g" | "UI" | "UFC" };
const MASS: Record<string, number> = { kg: 1000, g: 1, mg: 1e-3, mcg: 1e-6, "µg": 1e-6, ug: 1e-6, mL: 1, ml: 1 };

/** Amount per daily dose. shortcut: assumes the label dose is the daily amount; mL counted as g. */
export function perDose(it: Item, l: Label): Qty | null {
  if (it.amount == null || !it.unit) return null;
  let [u, per] = it.unit.trim().split("/");
  let v = it.amount;
  if (u === "%") [u, v, per] = ["g", v * 10, "kg"]; // % of the product = 10 g/kg
  if (per === "kg" || per === "g" || (!per && l.basis === "kg")) {
    if (!l.doseG) return null;
    v = per === "g" ? v * l.doseG : (v * l.doseG) / 1000;
  } else if (per) return null;
  if (u in MASS) return { v: v * MASS[u], u: "g" };
  if (u === "UI" || u === "UFC") return { v, u };
  return null;
}

function toNutrient(n: Nutrient, q: Qty, f: number | null): number | null {
  const unit = NUTRIENTS[n].unit;
  if (n === "de") return q.u === "g" ? q.v * 0.009 : null; // fat ≈ 9 Mcal DE/kg
  if (unit === "UI") return q.u === "UI" ? q.v : n === "vitE" && q.u === "g" ? q.v * 1000 : null; // 1 mg acetate = 1 UI
  if (q.u !== "g") return null;
  const g = q.v * (f ?? 1);
  return unit === "g" ? g : g * 1000;
}

// ---------- formatting (pt-BR)
export const fmt = (n: number) =>
  n.toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2 });
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };
export function qty(v: number, u: string): string {
  if (u === "g") return v >= 1 ? `${fmt(v)} g` : v >= 0.001 ? `${fmt(v * 1000)} mg` : `${fmt(v * 1e6)} mcg`;
  if (u === "UFC" && v > 0) {
    const e = Math.floor(Math.log10(v));
    return `${fmt(v / 10 ** e)} × 10${String(e).replace(/./g, (c) => SUP[c])} UFC`;
  }
  return `${fmt(v)} ${u}`;
}
const nq = (n: Nutrient, v: number) => `${fmt(v)} ${NUTRIENTS[n].unit}`;
export const studyRef = (s: Study) =>
  `${s.species ? `[outra espécie: ${s.species}] ` : ""}${s.ref}${s.pmid ? `. PMID ${s.pmid}` : ""}${s.doi ? `. doi:${s.doi}` : ""}`;

const WORK = { light: "leve", moderate: "moderado", heavy: "intenso", veryHeavy: "muito intenso" };
export function ctxLabel(c: Ctx): string {
  switch (c.cat) {
    case "maintenance": return `Manutenção, ${c.bw} kg`;
    case "exercise": return `Exercício ${WORK[c.work]}, ${c.bw} kg`;
    case "stallion": return `Garanhão ${c.breeding ? "em monta" : "fora de monta"}, ${c.bw} kg`;
    case "pregnancy": return `Gestação, ${c.month}º mês, ${c.bw} kg`;
    case "lactation": return `Lactação, ${c.month}º mês, ${c.bw} kg`;
    case "growing": return `Crescimento, ${c.ageMonths} ${c.ageMonths === 1 ? "mês" : "meses"} (adulto ${c.matureBw} kg; hoje ${fmt(bodyWeight(c))} kg)`;
  }
}

/** NRC category guessed from the label's "espécie/categoria" text. The screen lets the user change it. */
export function guessCtx(l: Label): Ctx {
  const t = norm(l.category ?? "");
  const bw = Number(t.match(/(?<![\d.])(\d{3,4})\s*kg/)?.[1] ?? 500);
  if (/lacta/.test(t)) return { cat: "lactation", month: 1, bw };
  if (/egua|gesta|prenhe/.test(t)) return { cat: "pregnancy", month: 9, bw };
  if (/potr/.test(t)) return { cat: "growing", ageMonths: /recem|neonat/.test(t) ? 1 : 12, matureBw: bw };
  if (/garanh/.test(t)) return { cat: "stallion", breeding: /reprodu|monta/.test(t), bw };
  if (/alta performance|alta intensidade/.test(t)) return { cat: "exercise", work: "heavy", bw };
  if (/atleta|esporte|prova|competi|treinamento|performance/.test(t)) return { cat: "exercise", work: "moderate", bw };
  return { cat: "maintenance", bw };
}

const blank = (s?: string | null) => !s || /^\s*$|\[|a preencher|a completar|_{2,}/i.test(s);

export function analyze(label: Label, ctxIn?: Ctx | null): Report {
  if (!norm(label.species).startsWith("equin"))
    return {
      product: label.name, outOfScope: `Produto para ${label.species}: fora do escopo desta ferramenta, que usa as exigências do NRC para equinos.`,
      nutrients: [], ratios: [], findings: [], sources: [],
    };

  const F: Finding[] = [];
  const add = (bucket: Bucket, text: string, extra: Omit<Finding, "bucket" | "text"> = {}) => F.push({ bucket, text, ...extra });
  const sources = new Set<string>([NRC, `${FORAGE.name}: ${FORAGE.source} (${FORAGE.status})`, `Teto: ${MTL.source} (${MTL.status})`, `${IN15}, garantias e expressão dos níveis`, `${IN22}, rotulagem`]);
  const ctx = ctxIn ?? guessCtx(label);
  const bw = bodyWeight(ctx), dm = dmIntake(ctx), req = requirements(ctx);
  const doseG = label.doseG ?? 0;
  const totalDm = dm + doseG / 1000; // shortcut: supplement counted as 100% DM
  const claimsText = norm([...label.claims, ...(label.citations ?? [])].join(" | "));

  // ---------- label-level rules (MAPA)
  if (blank(label.mapaReg)) add("falta", "Número de registro no MAPA, ou a palavra \"Isento\".", { refs: [`${IN22}, Art. 3, XIII`] });
  else if (!/^[A-Z]{2}[- ]?\d{5}-\d{5}$/.test(label.mapaReg!.trim()))
    add("ajustar", `Registro "${label.mapaReg}": conferir o formato; o exemplo da norma é UFXXXXX-YYYYY.`, { refs: [`${IN22}, Art. 35, IV`] });
  if (blank(label.rtCrmv)) add("falta", "Responsável técnico com número do CRMV.");
  else if (norm(label.rtName ?? "").includes(RT.name) && label.rtCrmv!.replace(/\D/g, "") !== RT.crmv)
    add("errado", `CRMV do responsável técnico: o rótulo traz "${label.rtCrmv}"; o registro do Renato é ${RT.shown}.`);
  if (blank(label.netContent)) add("falta", "Conteúdo ou peso líquido.", { refs: [`${IN22}, Art. 3, VII`] });
  if (!label.doseG) add("falta", "Modo de usar com a dose diária em gramas.", { refs: [`${IN22}, Art. 3, XI`] });
  const productText = [label.name, label.category, ...label.claims].join(" ");
  const noQty = label.qualitative.filter((n) => !EXCIPIENT.test(norm(n)) && matchActive(n, productText)?.kind !== "aditivo"); // vehicles need no guarantee
  if (!label.items.length && noQty.length)
    add("errado", `Os ingredientes ativos aparecem sem quantidade (${noQty.join(", ")}). Sem níveis de garantia não há como avaliar dose.`, { refs: [`${IN22}, Art. 3, VI`, `${IN15}, Art. 17`] });
  add("falta", "Conferir na arte final os itens obrigatórios que a transcrição não captura: CNPJ, endereço, SAC, \"Indústria Brasileira\", lote, fabricação, validade e conservação.", { refs: [`${IN22}, Art. 3`] });

  for (const c of label.claims) {
    const t = norm(c);
    if (FORBIDDEN.test(t)) add("errado", `Alegação "${c}": termo de tratamento, doença ou ação imunológica, vedado em rótulo de suplemento.`, { refs: [`${IN22}, Art. 34, V`] });
    if (UNPROVABLE.test(t)) add("errado", `Alegação "${c}": atributo que não se pode comprovar.`, { refs: [`${IN22}, Art. 34, VI`] });
  }

  // ---------- ingredients
  type Row = { it: Item; qual: boolean; q: Qty | null; nut: ReturnType<typeof nutrientOf>; act: Active | null };
  const rows: Row[] = [
    ...label.items.map((it) => ({ it, qual: false })),
    ...label.qualitative.map((name) => ({ it: { name, amount: null, unit: null } as Item, qual: true })),
  ].map((r) => ({ ...r, q: perDose(r.it, label), nut: nutrientOf(r.it.name), act: matchActive(r.it.name, productText) }));

  // A max line whose min line is also declared is the same ingredient: count and judge it once, by the minimum.
  const isMax = (it: Item) => it.kind === "max" || /\bmax(imo)?\b/.test(norm(it.name));
  const base = (it: Item) => norm(it.name).replace(/\(?\b(min|max)(imo)?\b\.?\)?/g, "").trim();
  const minNames = new Set(label.items.filter((it) => !isMax(it)).map(base));
  const maxOfMin = (it: Item) => isMax(it) && minNames.has(base(it));

  const supp: Partial<Record<Nutrient, number>> = {};
  const present = new Set<string>();
  let mass = 0, activeMass = 0;
  let caMin = false, caMax = false;
  for (const { it, qual, q, nut, act } of rows) {
    const t = norm(it.name);
    const unit = norm(it.unit ?? "");
    if (act) present.add(act.id);
    if (!qual && it.amount == null && !/qsp/.test(unit))
      add("errado", `${it.name}: garantia sem número ("${it.unit ?? "vazio"}"). Declarar em mg/kg, g/kg ou por dose.`, { item: it.name, refs: [`${IN15}, Art. 20`] });
    if (!qual && it.amount != null && !q && doseG && !/qsp/.test(unit))
      add("ajustar", `${it.name}: unidade "${it.unit ?? "vazia"}" não reconhecida, então ficou fora da conta. Usar g, mg, mcg, UI ou UFC, por dose, por kg ou em %.`, { item: it.name });
    if (/qsp/.test(t) && it.amount != null)
      add("errado", `${it.name}: QSP não leva quantidade fixa; é o veículo que completa a dose.`, { item: it.name });
    if (act?.id === "enzimas" && q?.u === "g")
      add("errado", `${it.name}: enzimas se garantem pela atividade (U/kg), não pelo peso.`, { item: it.name, refs: [`${IN15}, Art. 17, §1`] });
    if (nut && ["vitA", "vitD", "vitE"].includes(nut.n) && q?.u === "g")
      add("errado", `${it.name}: vitaminas A, D e E se declaram em UI.${nut.n === "vitE" ? ` Assumido 1 mg = 1 UI (acetato de dl-α-tocoferol): ${qty(q.v * 1000, "UI")}.` : ""}`, { item: it.name, refs: [`${IN15}, Art. 20, §1`] });
    if (nut?.salt)
      add("errado", `${it.name}: a garantia deve vir expressa como ${NUTRIENTS[nut.n].label.toLowerCase()}, não como sal ou quelato.${nut.f ? ` Assumido ${fmt(nut.f * 100)}% de ${NUTRIENTS[nut.n].label.toLowerCase()}.` : " Assumido que o número já é do elemento."}`, { item: it.name, refs: [`${IN15}, Art. 17, §1 e Art. 19`] });
    if (nut?.n === "ca") { caMin ||= it.kind === "min"; caMax ||= it.kind === "max"; }

    const pureElement = nut && MINERAL.has(nut.n) && nut.f == null && !nut.salt;
    if (q?.u === "g" && !GUARANTEE.test(t) && !pureElement && !maxOfMin(it)) {
      mass += q.v;
      if (!EXCIPIENT.test(t) && act?.kind !== "aditivo") activeMass += q.v;
    }
    if (nut && q) {
      const v = toNutrient(nut.n, q, nut.f);
      if (v != null) supp[nut.n] = (supp[nut.n] ?? 0) + v;
    }
    if (!act && !nut && !EXCIPIENT.test(t) && !GUARANTEE.test(t))
      add("falta", `${it.name}: sem registro no banco de evidências; pesquisar antes de alegar efeito.`, { item: it.name });
  }

  if ("ca" in supp && !(caMin && caMax))
    add("errado", "Cálcio precisa de garantia mínima e máxima em suplemento.", { refs: [`${IN15}, Art. 21-A`] });
  if (doseG && mass > doseG * 1.02)
    add("errado", `A soma dos ingredientes declarados (${qty(mass, "g")}) passa da dose de ${fmt(doseG)} g.`, { refs: [`${IN22}, Art. 4`] });
  const pct = claimsText.match(/(\d+)\s*% de ativos/);
  if (pct && doseG && Math.abs((activeMass / doseG) * 100 - Number(pct[1])) > 5)
    add("errado", `A alegação fala em ${pct[1]}% de ativos; os ativos declarados somam ${qty(activeMass, "g")} em ${fmt(doseG)} g (${fmt((activeMass / doseG) * 100)}%).`, { refs: [`${IN22}, Art. 34, I`] });

  // Claims and artwork that name an active absent from the formula.
  // Text already explained by a present active is blanked first, so "EPA/DHA" of a present omega-3 does not
  // read as the absent "DHA" entry. Form entries (organic Se, chelates…) qualify a nutrient, not an ingredient.
  const absent = (text: string) => {
    for (const { a, keys } of ACTIVES) if (present.has(a.id)) for (const k of keys) text = text.split(k).join(" ");
    return ACTIVES.filter(({ a, keys }) => !present.has(a.id) && !FORMS.has(a.id) && keys.some((k) => hit(text, k))).map(({ a }) => a.name);
  };
  const are = (xs: string[]) => (xs.length > 1 ? "que não estão" : "que não está");
  const inClaims = absent(claimsText);
  if (inClaims.length) add("errado", `As alegações citam ${inClaims.join(", ")}, ${are(inClaims)} na composição.`, { refs: [`${IN22}, Art. 32`] });
  const inArt = absent(norm((label.packText ?? []).join(" | ")));
  if (inArt.length) add("errado", `A arte da embalagem mostra ${inArt.join(", ")}, ${are(inArt)} na fórmula.`, { refs: [`${IN22}, Art. 34, I`] });

  // Citations checked against the studies in the database.
  const seen = new Set<string>();
  for (const cit of label.citations ?? []) {
    const c = norm(cit);
    for (const { a } of ACTIVES) for (const s of a.studies) {
      const author = s.ref.match(/^([A-ZÀ-Ý][a-zà-ÿ'-]{3,}) [A-Z]{1,3}\b/)?.[1]; // "Noble GK et al." — not "Equine Vet J"
      if (!author || !hit(c, norm(author)) || seen.has(s.ref)) continue;
      seen.add(s.ref);
      sources.add(studyRef(s));
      const yc = cit.match(/\b(19|20)\d{2}\b/)?.[0], ys = s.ref.match(/\b(19|20)\d{2}\b/)?.[0];
      if (yc && ys && yc !== ys) add("ajustar", `Citação "${cit}": o trabalho de ${author} no banco é de ${ys}, não de ${yc}; conferir a referência.`, { refs: [studyRef(s)] });
      add(["nenhuma", "contrária"].includes(a.evidence) ? "semEfeito" : "correto", `O trabalho citado (${s.ref}) encontrou: ${s.result}.`, { refs: [studyRef(s)] });
    }
  }

  // ---------- NRC: requirement, base forage, ceiling
  const nutrients: NutrientRow[] = (Object.keys(supp) as Nutrient[]).map((n) => {
    const per = FORAGE.perKgDM[n];
    const forage = per == null ? null : per * dm;
    const total = (forage ?? 0) + supp[n]!;
    const cap = ceiling(n, totalDm, bw);
    const status = cap != null && total > cap ? "teto" : total < req[n] ? "falta" : "ok";
    return { key: n, label: NUTRIENTS[n].label, unit: NUTRIENTS[n].unit, requirement: req[n], forage, supplement: supp[n]!, total, ceiling: cap, status };
  });
  for (const r of nutrients) {
    const share = r.supplement / r.requirement;
    if (r.status === "teto") {
      const max = Math.max(0, r.ceiling! - (r.forage ?? 0));
      add("errado", `${r.label}: o total da dieta (${nq(r.key, r.total)}) passa do teto do NRC (${nq(r.key, r.ceiling!)}).`, { refs: [MTL.source] });
      add("ajustar", `${r.label}: baixar o suplemento de ${nq(r.key, r.supplement)} para no máximo ${nq(r.key, max)} por dia${label.basis === "kg" && doseG ? ` (${nq(r.key, (max / doseG) * 1000)} por kg)` : ""}.`, { refs: [MTL.source] });
    } else if (r.status === "falta" && r.forage != null) {
      const need = Math.min(r.requirement - r.forage, (r.ceiling ?? Infinity) - r.forage);
      add("falta", `${r.label}: forragem + suplemento dão ${nq(r.key, r.total)}; a exigência é ${nq(r.key, r.requirement)}.`, { refs: [NRC] });
      add("ajustar", `${r.label}: para fechar a exigência com o feno base, o suplemento precisaria de ${nq(r.key, need)} por dia (hoje ${nq(r.key, r.supplement)}).`, { refs: [NRC] });
    }
    const highlighted = hit(claimsText, norm(r.key.startsWith("vit") ? r.label : r.label.split(" ")[0]));
    if (share < 0.05 && r.status !== "teto" && ((r.forage ?? 0) >= r.requirement || highlighted))
      add("irrelevante", `${r.label}: ${nq(r.key, r.supplement)} por dia é ${fmt(share * 100)}% da exigência (${nq(r.key, r.requirement)})${(r.forage ?? 0) >= r.requirement ? `, que o feno base já cobre (${nq(r.key, r.forage!)})` : ""}.`, { refs: [`${IN22}, Art. 34, IV`, NRC] });
  }

  const ratios: Report["ratios"] = [];
  if (supp.ca != null || supp.p != null) {
    const ca = nutrients.find((r) => r.key === "ca")?.total ?? (FORAGE.perKgDM.ca ?? 0) * dm;
    const p = nutrients.find((r) => r.key === "p")?.total ?? (FORAGE.perKgDM.p ?? 0) * dm;
    ratios.push({ name: "Ca:P", value: ca / p, note: "dieta total" });
    if (ca / p < 1) add("ajustar", `Relação Ca:P da dieta em ${fmt(ca / p)}:1; o NRC pede pelo menos 1:1.`, { refs: [NRC] });
  }
  if (supp.zn != null && supp.cu != null) {
    const v = supp.zn / supp.cu;
    ratios.push({ name: "Zn:Cu", value: v, note: "só o suplemento (forragem sem dado)" });
    if (v > 5) add("ajustar", `Relação Zn:Cu do suplemento em ${fmt(v)}:1; acima de 5:1 o zinco pode atrapalhar a absorção de cobre (alerta prático, rascunho).`);
  }
  if (supp.na != null && supp.k != null && supp.cl != null) {
    const expected = supp.na * (35.45 / 22.99) + supp.k * (35.45 / 39.1);
    if (Math.abs(supp.cl - expected) / expected <= 0.05)
      add("correto", `Cloro fecha com sódio e potássio na forma de cloretos: ${nq("cl", supp.cl)} declarados, ${nq("cl", expected)} calculados.`);
    else add("ajustar", `Cloro declarado ${nq("cl", supp.cl)}; com o sódio e o potássio como cloretos seriam ${nq("cl", expected)}.`);
  }

  // ---------- evidence for actives outside the NRC
  // One finding per active: a quantified line stands for the composition list.
  const quantified = new Set(rows.filter((r) => !r.qual && r.act).map((r) => r.act!.id));
  for (const { it, qual, q, nut, act } of rows) {
    if (!act) continue;
    if ((qual && quantified.has(act.id)) || maxOfMin(it)) continue;
    if (act.kind === "aditivo") {
      const refs = act.studies.map(studyRef);
      refs.forEach((r) => sources.add(r));
      const extra = { item: it.name, note: act.safety, refs, active: act.id };
      if (act.aliases.some((k) => hit(claimsText, norm(k))))
        add("errado", `${it.name}: ${act.role}, não é ativo, e as alegações o citam. Aditivo ou veículo não tem efeito a alegar no rótulo.`, extra);
      else add("correto", `${it.name}: ${act.verdict}`, extra);
      continue;
    }
    const d = act.effectiveDose;
    const target = d ? (d.perKgBW != null ? d.perKgBW * bw : d.perDay!) : null;
    const amount = q && d && q.u === d.unit ? q.v : null;
    const refs = act.studies.map(studyRef);
    refs.forEach((r) => sources.add(r));
    const lvl = `evidência ${act.evidence}`;
    const extra = { item: it.name, note: act.safety?.trim() === "-" ? undefined : act.safety, refs, active: act.id, extrapolation: act.extrapolation };
    if (act.evidence === "nenhuma" || act.evidence === "contrária") add("semEfeito", `${it.name}: ${lvl}. ${act.verdict}`, extra);
    else if (target != null && amount == null && q) add("ajustar", `${it.name}: declarado em ${q.u}, mas a dose testada é em ${d!.unit} (${qty(target, d!.unit)} por dia). Declarar na mesma unidade.`, extra);
    else if (target != null && amount == null) {
      if (it.amount == null) add("falta", `${it.name}: sem quantidade; a dose testada é ${qty(target, d!.unit)} por dia (${d!.duration}).`, extra);
    }
    else if (target != null && amount! < 0.9 * target) {
      add("irrelevante", `${it.name}: ${qty(amount!, d!.unit)} por dia, abaixo da dose testada de ${qty(target, d!.unit)} (${d!.duration}; ${lvl}). ${d!.note ?? ""}`.trim(), extra);
      let next = target, capNote = "";
      if (nut && d!.unit === "g") {
        const perG = toNutrient(nut.n, { v: 1, u: "g" }, nut.f) ?? 0;
        const row = nutrients.find((r) => r.key === nut.n);
        const cap = ceiling(nut.n, totalDm + (target - amount!) / 1000, bw);
        if (row && cap != null && perG && row.total + (target - amount!) * perG > cap) {
          next = amount! + (cap - row.total) / perG;
          capNote = ` (limitado pelo teto de ${NUTRIENTS[nut.n].label.toLowerCase()})`;
        }
      }
      const newDose = d!.unit === "g" && doseG ? ` A dose do produto passa de ${fmt(doseG)} g para ${fmt(doseG + next - amount!)} g.` : "";
      add("ajustar", `${it.name}: subir de ${qty(amount!, d!.unit)} para ${qty(next, d!.unit)} por dia${capNote}.${newDose} Se não couber, tirar o ativo das alegações.`, { item: it.name, refs: [`${IN22}, Art. 34, IV`, ...refs.slice(0, 1)] });
    } else if (target != null) add("correto", `${it.name}: ${qty(amount!, d!.unit)} por dia atinge a dose testada de ${qty(target, d!.unit)} (${d!.duration}; ${lvl}).`, extra);
    else if (act.evidence === "fraca") add("semEfeito", `${it.name}: ${lvl}, sem dose eficaz estabelecida em equinos. ${act.verdict}`, extra);
    else add("correto", `${it.name}: ${lvl}; sem dose de referência para comparar. ${act.verdict}`, extra);
  }

  return { product: label.name, ctx, ctxLabel: ctxLabel(ctx), bw, dmKg: dm, nutrients, ratios, findings: F, sources: [...sources] };
}
