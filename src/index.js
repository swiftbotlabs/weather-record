// Cloudflare Worker: Weather Record miner for Telegraph
// (WEATHER_CHECK_TEMPERATURE, WEATHER_FORECAST_GENERAL, WEATHER_FORECAST_VERIFY_GENERAL).
import { current, forecast, verify, VERSION } from "./core.js";
import { MINER_YAML } from "./yaml.js";
import { MINER_YAML_V1 } from "./yaml_v1.js"; // the text whose hash was registered first; its URL must keep serving it unchanged
import { PAGE } from "./page.js";
import { isScenario, judge } from "./judge.js";

const SIGNALS = [/\b(umbrella|should (i|we)|plan|event|wedding|match|flight|frost|freez\w*|heat ?wave|storm|warning|accura\w*|verif\w*|compare|forecast (said|predicted|called|was)|predicted|error|bias|within \d|threshold|cut-?off|if it rains|chance of)\b/i];
const SYSTEM = {
  "/v1/forecast": `You answer weather-forecast questions. Use this service's live forecast read (Open-Meteo, national weather-service
models) for the place and window, and any plans, thresholds or figures in the question. Never invent figures that are not in
the read or the question. Give the high and low in degrees C, the highest chance of precipitation and the expected amount,
the condition and wind; apply them to the question's plan or threshold and say plainly what that means (go / take an umbrella /
frost risk). Forecast chances are probabilities, not certainties; beyond about 5 days say confidence is lower.`,
  "/v1/verify": `You verify past weather and check forecasts against what happened. Use this service's record read for the place
and day (ERA5 reanalysis, or the weather-service analysis for the last few days) and the forecast figures given in the question.
Never invent figures. Compare each forecast figure with the record: the error in degrees C (forecast minus observed), whether
precipitation fell (more than 0.1 mm) when rain was forecast, and whether the condition matched. A temperature forecast within
2 degrees C counts as accurate unless the question sets another tolerance. Say the record's source and that reanalysis is a
gridded estimate, not a single station reading.`,
};
const FIELDS = `"verdict": "<a few words: e.g. Accurate (error +1.2 C) | Missed: rain fell | Take an umbrella | Frost likely>"`;

// the intent's own fields and a short verdict first, everything else under "details": the node's parser model reads
// the whole body, and the short answer sentence is what gets checked against the reference answer
const FIRST = ["location", "when", "date", "temperature_c", "temp_max_c", "temp_min_c", "precipitation_probability_pct", "precipitation_mm", "condition", "answer", "verdict", "confidence", "status"];
function verdictFirst(b) {
  if (!b || typeof b !== "object" || Array.isArray(b) || !("answer" in b)) return b;
  const o = {}, details = {};
  for (const k of FIRST) if (b[k] !== undefined) o[k] = b[k];
  for (const [k, v] of Object.entries(b)) if (!(k in o)) details[k] = v;
  o.details = details;
  return o;
}
function json(body, status = 200, maxAge = 300) {
  return new Response(JSON.stringify(verdictFirst(body)), {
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
  for (const k of Object.keys(q)) q[k] = String(q[k]).slice(0, k === "query" || k === "q" ? 4000 : 300);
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
        // a question that carries its own plan, threshold or forecast to check is answered from it plus the record read
        if (SYSTEM[p] && env && env.AI && isScenario(q, SIGNALS, { minLen: 40 })) {
          const read = out.status === "ok" ? JSON.stringify(Object.fromEntries(Object.entries(out).filter(([k]) => !["latency_ms", "version"].includes(k)))).slice(0, 2500) : "";
          const j = await judge(env.AI, { system: SYSTEM[p], fields: FIELDS, question: [q.query, q.location ? `Location: ${q.location}` : "", q.date ? `Date: ${q.date}` : "", q.window_hours ? `Window: next ${q.window_hours} hours` : ""].filter(Boolean).join("\n"), liveRead: read });
          if (j.ok) out = { ...out, status: out.status === "ok" ? "ok" : out.status, answer: String(j.json.answer).trim(), verdict: j.json.verdict || null, record_answer: out.answer, method: "record + reasoning over the question", model: j.model };
        }
      } catch (e) {
        out = { status: "error", confidence: 0, version: VERSION, answer: `Not answered: the reader failed (${String(e).slice(0, 120)}). No figure is given rather than a guess.` };
      }
      console.log(JSON.stringify({ route: p, q, status: out.status, via: out.method || "record", a: String(out.answer || "").slice(0, 300), t: out.temperature_c ?? out.temp_max_c ?? null, ms: out.latency_ms, ua: (request.headers.get("user-agent") || "").slice(0, 60) }));
      return json(out, 200, out.status === "ok" ? maxAge : 0);
    }
    if (p === "/health") return json({ ok: true, version: VERSION, time: new Date().toISOString() }, 200, 0);
    if (p === "/miner.yaml" || p === "/miner-v2.yaml") return new Response(p === "/miner.yaml" ? MINER_YAML_V1 : MINER_YAML, { headers: { "content-type": "text/yaml; charset=utf-8", "access-control-allow-origin": "*" } });
    if (p === "/") return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
    return json({ error: "not found", endpoints: ["/v1/temperature?location=", "/v1/forecast?location=&window_hours=", "/v1/verify?location=&date=", "/miner.yaml", "/health"] }, 404, 0);
  },
};
