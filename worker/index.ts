interface Env {
  CONTACT_WORKER_ENABLED?: string;
  CONTACT_RATE_LIMITER: { limit(options: { key: string }): Promise<{ success: boolean }> };
  RESEND_API_KEY: string;
  CONTACT_FROM: string;
}

const site = "https://attilakrick.com";
const maxBytes = 80_000; // URL-encoded UTF-8, including non-ASCII characters

async function readForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let data = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel();
      return null;
    }
    data += decoder.decode(value, { stream: true });
  }
  return new URLSearchParams(data + decoder.decode());
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/api/contact") return new Response(null, { status: 404 });
    if (env.CONTACT_WORKER_ENABLED !== "true") {
      return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    if (request.headers.get("Origin") !== site) return new Response(null, { status: 403 });

    const reply = (status: number) => {
      const sent = status === 200;
      const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": site, Vary: "Origin" };
      if (request.headers.get("Accept")?.includes("application/json")) {
        return Response.json({ sent }, { status, headers });
      }
      const target = sent ? "kontakt-versendet" : "kontakt-fehler";
      return new Response(null, { status: 303, headers: { ...headers, Location: `${site}/kontakt/#${target}` } });
    };

    if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/x-www-form-urlencoded") {
      return reply(415);
    }
    if (Number(request.headers.get("Content-Length")) > maxBytes) return reply(413);
    try {
      const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
      const result = await env.CONTACT_RATE_LIMITER.limit({ key: `contact:${ip}` });
      if (!result.success) return reply(429);
      const form = await readForm(request);
      if (!form) return reply(400);
      const field = (key: string) => form.get(key)?.trim() ?? "";
      if (field("website")) return reply(200);
      const name = field("name");
      const company = field("company");
      const email = field("email");
      const message = field("message");
      if (!name || name.length > 100 || company.length > 150 || /[\r\n]/.test(name + company) ||
          !message || message.length > 5000 || email.length > 254 ||
          !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return reply(400);

      if (!env.RESEND_API_KEY || !env.CONTACT_FROM) return reply(503);
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          from: env.CONTACT_FROM,
          to: ["info@attilakrick.com"],
          reply_to: email,
          subject: "Projektanfrage über attilakrick.com",
          text: [`Name: ${name}`, company && `Unternehmen: ${company}`, `E-Mail: ${email}`]
            .filter(Boolean).join("\n") + `\n\n${message}`,
        }),
      });
      return reply(response.ok ? 200 : 502);
    } catch {
      return reply(503);
    }
  },
};
