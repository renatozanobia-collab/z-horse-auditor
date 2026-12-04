import { afterAll, expect, test } from "bun:test";
import { NoKeyError, readLabel } from "../src/readLabel";

const label = { name: "Teste", species: "equino", doseG: 30, basis: "dose", items: [{ name: "Biotina", amount: 20, unit: "mg" }] };
let body: any = null;
let reply: Record<string, unknown> = { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(label) }] };
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    body = await req.json();
    return Response.json({
      id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", stop_details: null,
      usage: { input_tokens: 1, output_tokens: 1 }, ...reply,
    });
  },
});
afterAll(() => server.stop(true));
const file = { data: new Uint8Array([1, 2, 3]), mediaType: "image/png" };

test("no key gives a clear error", async () => {
  delete process.env.ANTHROPIC_API_KEY;
  expect(readLabel(file)).rejects.toBeInstanceOf(NoKeyError);
});

test("sends the image with the schema and returns the label", async () => {
  process.env.ANTHROPIC_API_KEY = "test";
  process.env.ANTHROPIC_BASE_URL = `http://localhost:${server.port}`;
  const l = await readLabel(file);
  expect(l.items[0].name).toBe("Biotina");
  expect(body.model).toBe("claude-opus-5-5");
  expect(body.output_config.format.type).toBe("json_schema");
  expect(JSON.stringify(body.output_config.format.schema)).not.toContain('"type":['); // nullable fields must use anyOf
  expect(body.messages[0].content[0]).toMatchObject({ type: "image", source: { media_type: "image/png", data: "AQID" } });
});

test("a refusal is reported, not parsed", async () => {
  reply = { stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: "motivo" }, content: [] };
  expect(readLabel(file)).rejects.toThrow("recusou");
});
