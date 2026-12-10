// Prints how the auditor treats each market active (data/market.json), most frequent first. Usage: bun scripts/market-status.ts [status]
import market from "../data/market.json";
import { recognize } from "../src/analyze";

const only = process.argv[2];
const rows = market.actives.map((a) => ({ ...a, ...recognize(a.name) })).filter((a) => !only || a.status === only);
const count: Record<string, number> = {};
for (const a of rows) count[a.status] = (count[a.status] ?? 0) + 1;
console.log(count);
for (const a of rows) console.log(`${a.p.length}\t${a.status}\t${a.entry ?? ""}\t${a.kind}\t${a.group}\t${a.name}`);
