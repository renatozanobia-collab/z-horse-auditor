// Server: the screen, the 18 sample labels, AI label reading, analysis, the PDF and the evidence pages.
// Locally it listens on 127.0.0.1 only; online (HOST=0.0.0.0, see Dockerfile) it refuses to start without AUDITOR_PASSWORD.
import evidence from "./data/evidence.json";
import labels from "./fixtures/labels.json";
import market from "./data/market.json";
import { analyze, type Label, recognize } from "./src/analyze";
import { denied } from "./src/auth";
import type { Ctx } from "./src/nrc";
import { reportPdf } from "./src/pdf";
import { ACCEPTED, NoKeyError, readLabel } from "./src/readLabel";

const MAX = 20 * 1024 * 1024;
const HOST = process.env.HOST ?? "127.0.0.1";
const PASSWORD = process.env.AUDITOR_PASSWORD || undefined;
if (HOST !== "127.0.0.1" && !PASSWORD) throw new Error("AUDITOR_PASSWORD is required when the server is reachable from outside this machine.");

const fail = (status: number, error: string) => Response.json({ error }, { status });
const guard = (handler: (req: Request) => Response | Promise<Response>) => (req: Request) => denied(req, PASSWORD) ?? handler(req);
const page = (name: string) => guard(() => new Response(Bun.file(`${import.meta.dir}/public/${name}.html`)));

// The bank's answer for each market active, computed once per start so new evidence entries show up after a deploy.
const marketView = { ...market, actives: market.actives.map((a) => ({ ...a, ...recognize(a.name) })) };

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3090),
  hostname: HOST,
  routes: {
    "/": page("index"),
    "/evidencias": page("evidencias"),
    "/revisao": page("revisao"),
    "/mercado": page("mercado"),
    "/api/labels": guard(() => Response.json(labels)),
    "/api/market": guard(() => Response.json(marketView)),
    "/api/evidence": guard(() => Response.json(evidence)),
    "/api/read": {
      POST: guard(async (req) => {
        const file = (await req.formData()).get("file");
        if (!(file instanceof File)) return fail(400, "Envie a foto ou o PDF do rótulo.");
        if (!ACCEPTED.includes(file.type)) return fail(415, "Formato aceito: JPG, PNG, WEBP, GIF ou PDF.");
        if (file.size > MAX) return fail(413, "Arquivo acima de 20 MB.");
        try {
          const label = await readLabel({ data: new Uint8Array(await file.arrayBuffer()), mediaType: file.type });
          return Response.json(label);
        } catch (e) {
          if (e instanceof NoKeyError)
            return fail(503, "Leitura por IA desligada: falta a ANTHROPIC_API_KEY (no arquivo .env desta pasta ou nas variáveis do Railway). Enquanto isso, escolha um rótulo da lista ou preencha à mão.");
          return fail(502, `Não consegui ler o rótulo: ${(e as Error).message}`);
        }
      }),
    },
    "/api/analyze": {
      POST: guard(async (req) => {
        const { label, ctx } = (await req.json()) as { label: Label; ctx?: Ctx };
        if (!label?.name || !Array.isArray(label.items)) return fail(400, "Rótulo incompleto.");
        return Response.json(analyze(label, ctx));
      }),
    },
    "/api/pdf": {
      POST: guard(async (req) => {
        const { label, ctx } = (await req.json()) as { label: Label; ctx?: Ctx };
        if (!label?.name || !Array.isArray(label.items)) return fail(400, "Rótulo incompleto.");
        const r = analyze(label, ctx);
        const name = r.product.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "rotulo";
        return new Response(reportPdf(r), {
          headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="auditoria-${encodeURIComponent(name)}.pdf"` },
        });
      }),
    },
  },
  fetch: guard(() => fail(404, "Não encontrado.")),
});
console.log(`Z-Horse Auditor em http://${server.hostname}:${server.port}${PASSWORD ? " (com senha)" : ""}`);
