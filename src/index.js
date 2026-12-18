// Cloudflare Worker: Weather Record miner for Telegraph
// (WEATHER_CHECK_TEMPERATURE, WEATHER_FORECAST_GENERAL, WEATHER_FORECAST_VERIFY_GENERAL).
import { current, forecast, verify, VERSION } from "./core.js";
import { MINER_YAML } from "./yaml.js";
import { PAGE } from "./page.js";

function json(body, status = 200, maxAge = 300) {
  return new Response(JSON.stringify(body, null, 1), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": `public, max-age=${maxAge}` },
  });
}

async function params(request, url) {
  const q = Object.fromEntries(url.searchParams.entries());
  if (request.method === "POST") {
    try {
      const b = await request.json();
      if (b && typeof b === "object") for (const [k, v] of Object.entries(b)) if (v != null && typeof v !== "object") q[k] = String(v);
    } catch { /* not JSON: query string only */ }
  }
  for (const k of Object.keys(q)) q[k] = String(q[k]).slice(0, 300);
  return q;
}

const ROUTES = { "/v1/temperature": [current, 300], "/v1/forecast": [forecast, 900], "/v1/verify": [verify, 3600] };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type" } });
    if (ROUTES[p]) {
      const [fn, maxAge] = ROUTES[p];
      const q = await params(request, url);
      let out;
      try {
        out = await fn(fetch, q);
      } catch (e) {
        out = { status: "error", confidence: 0, version: VERSION, answer: `Not answered: the reader failed (${String(e).slice(0, 120)}). No figure is given rather than a guess.` };
      }
      console.log(JSON.stringify({ route: p, q, status: out.status, t: out.temperature_c ?? out.temp_max_c ?? null, ms: out.latency_ms, ua: (request.headers.get("user-agent") || "").slice(0, 60) }));
      return json(out, 200, out.status === "ok" ? maxAge : 0);
    }
    if (p === "/health") return json({ ok: true, version: VERSION, time: new Date().toISOString() }, 200, 0);
    if (p === "/miner.yaml") return new Response(MINER_YAML, { headers: { "content-type": "text/yaml; charset=utf-8", "access-control-allow-origin": "*" } });
    if (p === "/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
    return json({ error: "not found", endpoints: ["/v1/temperature?location=", "/v1/forecast?location=&window_hours=", "/v1/verify?location=&date=", "/miner.yaml", "/health"] }, 404, 0);
  },
};
