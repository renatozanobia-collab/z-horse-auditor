// NRC 2007 (Nutrient Requirements of Horses, 6th ed.) requirement equations,
// ported from the calcVals() routine of the official NRC 2007 program.
// Units: DE Mcal/d; CP, Lys, macrominerals g/d; trace minerals, thiamin, riboflavin mg/d; vitamins A/D/E IU/d.

export type Work = "light" | "moderate" | "heavy" | "veryHeavy";
export type Ctx =
  | { cat: "maintenance"; bw: number; intakePct?: number }
  | { cat: "exercise"; work: Work; bw: number; intakePct?: number }
  | { cat: "stallion"; breeding: boolean; bw: number; intakePct?: number }
  | { cat: "pregnancy"; month: number; bw: number; intakePct?: number }
  | { cat: "lactation"; month: number; bw: number; intakePct?: number }
  | { cat: "growing"; ageMonths: number; matureBw: number; work?: Work; intakePct?: number };

export const NUTRIENTS = {
  de: { label: "Energia digestível", unit: "Mcal" },
  cp: { label: "Proteína bruta", unit: "g" },
  lys: { label: "Lisina", unit: "g" },
  ca: { label: "Cálcio", unit: "g" },
  p: { label: "Fósforo", unit: "g" },
  mg: { label: "Magnésio", unit: "g" },
  k: { label: "Potássio", unit: "g" },
  na: { label: "Sódio", unit: "g" },
  cl: { label: "Cloro", unit: "g" },
  s: { label: "Enxofre", unit: "g" },
  co: { label: "Cobalto", unit: "mg" },
  cu: { label: "Cobre", unit: "mg" },
  i: { label: "Iodo", unit: "mg" },
  fe: { label: "Ferro", unit: "mg" },
  mn: { label: "Manganês", unit: "mg" },
  zn: { label: "Zinco", unit: "mg" },
  se: { label: "Selênio", unit: "mg" },
  vitA: { label: "Vitamina A", unit: "UI" },
  vitD: { label: "Vitamina D", unit: "UI" },
  vitE: { label: "Vitamina E", unit: "UI" },
  thiamin: { label: "Tiamina (B1)", unit: "mg" },
  riboflavin: { label: "Riboflavina (B2)", unit: "mg" },
} as const;
export type Nutrient = keyof typeof NUTRIENTS;
export type Req = Record<Nutrient, number>;

const IDX: Record<Work, number> = { light: 0, moderate: 1, heavy: 2, veryHeavy: 3 };
const SWEAT = [0.0025, 0.005, 0.01, 0.02];

/** Body weight the requirement is computed for (growing horses: weight at that age). */
export function bodyWeight(c: Ctx): number {
  if (c.cat !== "growing") return c.bw;
  return (c.matureBw * (9.7 + 90.3 * (1 - Math.exp(-0.0772 * c.ageMonths)))) / 100;
}

/** Dry-matter intake, kg/d. Default 2% of body weight; 2.5% for lactation and growth (NRC 2007 ranges). */
export const dmIntake = (c: Ctx) =>
  ((c.intakePct ?? (c.cat === "lactation" || c.cat === "growing" ? 2.5 : 2)) / 100) * bodyWeight(c);

export function requirements(c: Ctx): Req {
  const BW = bodyWeight(c);
  const DM = dmIntake(c);
  // maintenance, average
  const r: Req = {
    de: 0.0333 * BW, cp: 1.26 * BW, lys: 0,
    ca: 0.04 * BW, p: 0.028 * BW, mg: 0.015 * BW, k: 0.05 * BW, na: 0.02 * BW, cl: 0.08 * BW, s: 1.5 * DM,
    co: 0.05 * DM, cu: 0.2 * BW, i: 0.35 * DM, fe: 40 * DM, mn: 40 * DM, zn: 40 * DM, se: 0.1 * DM,
    vitA: 30 * BW, vitD: 6.6 * BW, vitE: 1.0 * BW, thiamin: 0.06 * BW, riboflavin: 0.04 * BW,
  };

  if (c.cat === "exercise") {
    const i = IDX[c.work];
    const sweat = SWEAT[i] * BW;
    r.de = i === 3 ? 0.0363 * BW * 1.9 : 0.0333 * BW * [1.2, 1.4, 1.6][i];
    r.cp = 1.26 * BW + [0.089, 0.177, 0.266, 0.354][i] * BW + (sweat * 7.8 * 2) / 0.79;
    r.ca = [0.06, 0.07, 0.08, 0.08][i] * BW;
    r.p = [0.036, 0.042, 0.058, 0.058][i] * BW;
    r.mg = [0.019, 0.023, 0.03, 0.03][i] * BW;
    r.k = 0.05 * BW + 2.8 * sweat;
    r.na = 0.02 * BW + 3.1 * sweat;
    r.cl = 0.08 * BW + 5.3 * sweat;
    r.cu = 10 * DM;
    r.vitA = 45 * BW;
    r.vitE = [1.6, 1.8, 2.0, 2.0][i] * BW;
    r.thiamin = [0.06, 0.113, 0.125, 0.125][i] * BW;
    r.riboflavin = [0.04, 0.045, 0.05, 0.05][i] * BW;
  } else if (c.cat === "stallion") {
    r.de = 0.0363 * BW;
    r.cp = 1.44 * BW;
    if (c.breeding) {
      const sweat = 0.0025 * BW;
      r.de = 0.0363 * BW * 1.2;
      r.cp = 1.44 * BW + (sweat * 7.8 * 2) / 0.79 + 0.089 * BW;
      r.ca = 0.06 * BW; r.p = 0.036 * BW; r.mg = 0.019 * BW;
      r.k = 0.05 * BW + 2.8 * sweat; r.na = 0.02 * BW + 3.1 * sweat; r.cl = 0.08 * BW + 5.3 * sweat;
      r.cu = 10 * DM; r.vitA = 45 * BW; r.vitE = 1.6 * BW;
    }
  } else if (c.cat === "pregnancy" && c.month >= 5) {
    const day = c.month * 30.4;
    const birthWt = 0.097 * BW;
    const fetal = 1e-7 * day ** 3.5512 * 0.01 * birthWt;
    const pu = (-0.0135 + 0.00009 * day) * BW;
    const gain = 3.5512e-7 * day ** 2.5512 * 0.01 * birthWt + 0.00009 * BW;
    r.de = 0.0333 * BW + 0.0333 * 2 * (fetal + pu) + (0.03 * gain * 9.4 + 0.2 * gain * 5.6) / 0.6;
    r.cp = 1.26 * BW + (gain * 1000 * 2 * 0.2) / 0.79;
    if (c.month >= 9) {
      Object.assign(r, { ca: 0.072 * BW, p: 0.0525 * BW, mg: 0.0153 * BW, k: 0.0517 * BW, na: 0.022 * BW, cl: 0.082 * BW, cu: 0.25 * BW, i: 0.4 * DM, fe: 50 * DM });
    } else if (c.month >= 7) {
      Object.assign(r, { ca: 0.056 * BW, p: 0.04 * BW, mg: 0.0152 * BW });
    }
    r.vitA = 60 * BW;
  } else if (c.cat === "lactation") {
    const m = Math.min(Math.max(Math.round(c.month), 1), 6);
    const milk = [0.0326, 0.0324, 0.0299, 0.0271, 0.0244, 0.0218][m - 1] * BW;
    const early = m <= 3;
    r.de = (BW > 700 ? 0.0333 : 0.0363) * BW + (milk * 10 * 50) / (1000 * 0.6);
    r.cp = 1.44 * BW + milk * 50;
    r.lys = 0.043 * 1.44 * BW + milk * 3.3;
    r.na = 0.02 * BW + milk * (early ? 0.17 : 0.14);
    r.ca = 0.04 * BW + (milk * (early ? 1.2 : 0.8)) / 0.5;
    r.p = (0.01 / 0.45) * BW + (milk * (early ? 0.75 : 0.5)) / 0.45;
    r.mg = 0.015 * BW + (milk * (m >= 6 ? 0.045 : 0.09)) / 0.4;
    r.k = 0.05 * BW + (milk * (early ? 0.7 : 0.4)) / 0.5;
    Object.assign(r, { cl: 0.091 * BW, cu: 0.25 * BW, fe: 50 * DM, vitA: 60 * BW, vitE: 2 * BW, thiamin: 0.075 * BW, riboflavin: 0.05 * BW });
  } else if (c.cat === "growing") {
    const age = c.ageMonths;
    const adg = (c.matureBw * 6.97121 * Math.exp(-0.0772 * age)) / (30.4 * 100);
    const workF = c.work ? [1.2, 1.4, 1.6, 1.9][IDX[c.work]] : 1;
    r.de = ((56.5 * age ** -0.145) / 1000) * BW * workF + (1.99 + 1.21 * age - 0.021 * age ** 2) * adg;
    const eff = age < 6.5 ? 0.5 : age < 8.5 ? 0.45 : age < 10.5 ? 0.4 : age < 11.5 ? 0.35 : 0.3;
    r.cp = 1.44 * BW + (adg * 1000 * 0.2) / eff / 0.79;
    Object.assign(r, {
      mg: 0.015 * BW + 1.25 * adg, k: 0.05 * BW + 3 * adg, na: 0.02 * BW + 1 * adg,
      ca: 0.072 * BW + 32 * adg, p: 0.04 * BW + 17.8 * adg,
      cu: 0.25 * BW, fe: 50 * DM, vitA: 45 * BW, vitE: 2 * BW, thiamin: 0.075 * BW, riboflavin: 0.05 * BW,
    });
    // The NRC program ends by setting vitamin D to 20×BW for every category, which looks like a bug;
    // 6.6×BW is kept here.
  }
  if (!r.lys) r.lys = 0.043 * r.cp;
  return r;
}

/** Default base forage: Tifton-85 hay, per kg DM. null = no data. Status: rascunho. */
export const FORAGE = {
  name: "Feno de Tifton-85",
  source:
    "CQBAL 4.0 (Valadares Filho et al., UFV) para PB, Ca, P e ED (Pagan); NRC 2007, tabela de alimentos (Bermudagrass hay - Tifton-85) para Na, Cl, K e lisina como fração da PB",
  status: "rascunho",
  perKgDM: {
    de: 1.73, cp: 92.7, lys: 92.7 * (0.48 / 13.7), ca: 4.1, p: 2.4, k: 14.0, na: 1.4, cl: 5.4,
  } as Partial<Record<Nutrient, number>>,
};

/**
 * Maximum tolerable levels, per kg of total-diet DM (vitamin D: per kg body weight per day).
 * Source: NRC 2007 Table 16-1 as reported (NRC 2005 MTL). Status: rascunho, to confirm in the book.
 */
export const MTL = {
  source: "NRC 2005 (Mineral Tolerance of Animals), como citado no NRC 2007, tabela 16-1; a confirmar",
  status: "rascunho",
  perKgDM: {
    ca: 20, p: 6, mg: 8, k: 30, s: 12.5,
    na: 60 * 0.393, cl: 60 * 0.607, // from NaCl 6% of DM
    co: 25, cu: 250, i: 5, fe: 500, mn: 400, se: 2, zn: 500,
    vitA: 16000, vitE: 1000,
  } as Partial<Record<Nutrient, number>>,
  vitDPerKgBW: 44,
};

/** Per-day ceiling for one nutrient, or null when NRC gives none. */
export function ceiling(n: Nutrient, totalDmKg: number, bw: number): number | null {
  if (n === "vitD") return MTL.vitDPerKgBW * bw;
  const v = MTL.perKgDM[n];
  return v == null ? null : v * totalDmKg;
}
