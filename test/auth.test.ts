import { describe, expect, test } from "bun:test";
import { denied } from "../src/auth";

const req = (auth?: string) => new Request("http://x/", auth ? { headers: { authorization: auth } } : {});
const basic = (user: string, pass: string) => `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

describe("password gate", () => {
  test("asks for the password, refuses a wrong one and lets the right one in, whatever the user name", () => {
    expect(denied(req(), "cavalo:baio")?.status).toBe(401);
    expect(denied(req(), "cavalo:baio")?.headers.get("www-authenticate")).toStartWith("Basic");
    expect(denied(req(basic("renato", "errada")), "cavalo:baio")?.status).toBe(401);
    expect(denied(req("Bearer cavalo:baio"), "cavalo:baio")?.status).toBe(401);
    expect(denied(req(basic("", "cavalo:baio")), "cavalo:baio")).toBeUndefined();
    expect(denied(req(basic("qualquer", "cavalo:baio")), "cavalo:baio")).toBeUndefined();
  });

  test("no password configured means no gate (local use)", () => {
    expect(denied(req(), undefined)).toBeUndefined();
  });
});
