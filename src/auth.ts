// Password gate for the online auditor. The browser asks once (HTTP Basic) and resends it with every request; the user name is ignored.
// shortcut: no limit on wrong attempts, so a long password is the defense; add a per-IP limit if the address leaks.
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

export function denied(req: Request, password: string | undefined): Response | undefined {
  if (!password) return;
  const [scheme, value] = (req.headers.get("authorization") ?? "").split(" ");
  const given = scheme === "Basic" && value ? Buffer.from(value, "base64").toString("utf8").split(":").slice(1).join(":") : "";
  if (timingSafeEqual(digest(given), digest(password))) return;
  return new Response("Senha necessária.", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="Z-Horse Auditor", charset="UTF-8"', "content-type": "text/plain; charset=utf-8" },
  });
}
