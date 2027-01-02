import test from "node:test";
import assert from "node:assert/strict";
import worker from "./index.ts";

const origin = "https://attilakrick.com";
const fields = { name: "Test", email: "test@example.org", message: "Frage äöü" };
const env = {
  CONTACT_WORKER_ENABLED: "true",
  CONTACT_RATE_LIMITER: { limit: async () => ({ success: true }) },
  CONTACT_FROM: "test@example.org",
  RESEND_API_KEY: "mock",
};

function send(values = {}, headers = {}, bindings = {}) {
  return worker.fetch(new Request("https://kontakt.krick.me/api/contact", {
    method: "POST",
    headers: { Origin: origin, Accept: "application/json", ...headers },
    body: new URLSearchParams({ ...fields, ...values }),
  }), { ...env, ...bindings });
}

test("Ohne Freigabe weder Body lesen noch Rate Limit oder Versand aufrufen", async (t) => {
  const mail = t.mock.method(globalThis, "fetch", async () => Response.error());
  const limiter = t.mock.fn(async () => ({ success: true }));
  for (const flag of [undefined, "false"]) {
    const request = new Request("https://kontakt.krick.me/api/contact", {
      method: "POST", headers: { Origin: origin }, body: new URLSearchParams(fields),
    });
    const response = await worker.fetch(request, {
      ...env, CONTACT_WORKER_ENABLED: flag, CONTACT_RATE_LIMITER: { limit: limiter },
    });
    assert.equal(response.status, 503);
    assert.equal(request.bodyUsed, false);
  }
  assert.equal(limiter.mock.callCount(), 0);
  assert.equal(mail.mock.callCount(), 0);
});

for (const [label, values, headers, bindings, status] of [
  ["Fremde Website", {}, { Origin: "https://autor.krick.me" }, {}, 403],
  ["Fehlende Nachricht", { message: " " }, {}, {}, 400],
  ["Ungültige Adresse", { email: "abc" }, {}, {}, 400],
  ["Zusatzempfänger", { email: "a@example.org,b@example.org" }, {}, {}, 400],
  ["Überlänge", { message: "x".repeat(5001) }, {}, {}, 400],
  ["Übergröße ohne Content-Length", { message: "x".repeat(80001) }, {}, {}, 400],
  ["Spamfalle", { website: "spam" }, {}, {}, 200],
  ["Rate Limit", {}, {}, { CONTACT_RATE_LIMITER: { limit: async () => ({ success: false }) } }, 429],
  ["Fehlender Absender", {}, {}, { CONTACT_FROM: "" }, 503],
]) {
  test(label, async (t) => {
    const mock = t.mock.method(globalThis, "fetch", async () => Response.error());
    const r = await send(values, headers, bindings);
    assert.equal(r.status, status);
    assert.equal(mock.mock.callCount(), 0);
    assert.equal(r.headers.get("set-cookie"), null);
  });
}

test("Versand, feste Empfängeradresse, CORS und Rückleitung ohne JavaScript", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({ id: "mock" }));
  const r = await send({ company: "Firma", to: "other@example.org" });
  assert.equal(r.headers.get("access-control-allow-origin"), origin);
  assert.deepEqual(await r.json(), { sent: true });
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, "https://api.resend.com/emails");
  const mail = JSON.parse(options.body);
  assert.deepEqual(mail.to, ["info@attilakrick.com"]);
  assert.equal(mail.reply_to, fields.email);
  assert.match(mail.text, /Firma/);
  assert.ok(mail.text.includes(fields.message));
  const redirect = await send({}, { Accept: "text/html" });
  assert.equal(redirect.status, 303);
  assert.equal(redirect.headers.get("location"), `${origin}/kontakt/#kontakt-versendet`);
});

test("Versandfehler ohne Daten des Anbieters", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("internal", { status: 500 }));
  const r = await send();
  assert.equal(r.status, 502);
  assert.deepEqual(await r.json(), { sent: false });
  assert.equal((await send({}, { Accept: "text/html" })).headers.get("location"), `${origin}/kontakt/#kontakt-fehler`);
});
