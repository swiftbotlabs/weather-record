// Model calls cost a shared daily allowance, and anybody can send a question. Each Worker therefore keeps a daily budget, and each
// caller a part of it, in one small Durable Object. When either is used up the plain sentence from the record is returned, with no model.
// No budget object, or no reply from it, means no model call.
export const DAY = 900, CALLER = 450; // neurons, Cloudflare's unit; the free allowance is 10,000 a day for all Workers of the account
const RATE = [[/gpt-oss-120b/, 0.0319, 0.0682], [/llama-3\.3-70b/, 0.0267, 0.2049], [/gemma-4/, 0.0091, 0.0273], [/glm-4\.7/, 0.0055, 0.0364]], rate = (id) => RATE.find(([re]) => re.test(id)) || [0, 0.04, 0.25]; // neurons per token in and out
export const price = (id, tokIn, tokOut) => { const [, a, b] = rate(id); return Math.ceil(tokIn * a + tokOut * b); };
export class Budget {
  constructor(state) { this.s = state.storage; }
  async fetch(request) {
    const { day, who, cost, back } = await request.json(); let b = await this.s.get("b"); if (b?.day !== day) b = { day, all: 0, by: {} };
    const mine = b.by[who] || 0; let ok = true;
    if (back) { b.all = Math.max(0, b.all - back); b.by[who] = Math.max(0, mine - back); }
    else if (b.all + cost > DAY || mine + cost > CALLER) ok = false;
    else { b.all += cost; b.by[who] = mine + cost; }
    if (ok) await this.s.put("b", b); return Response.json({ ok, full: b.all + 20 > DAY });
  }
}
const today = () => new Date().toISOString().slice(0, 10), LONG = 20000;
// a caller is a hash that changes every day; an IPv6 caller is counted by its network
async function callerOf(request, day) { const ip = request?.headers?.get("cf-connecting-ip") || "none", net = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip, h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day} ${net}`)); return [...new Uint8Array(h).slice(0, 8)].map((x) => x.toString(16).padStart(2, "0")).join(""); }
let spentOn = "";
// env with a model that asks the budget first
export function metered(env, request) {
  if (!env?.AI) return env;
  const ask = async (body) => { const day = today(); const r = await env.BUDGET.get(env.BUDGET.idFromName("day")).fetch("https://budget/", { method: "POST", body: JSON.stringify({ day, who: await callerOf(request, day), ...body }) }); return r.json(); };
  const run = async (id, input) => {
    const used = () => new Error("4006 this service's own allowance is used up for today"), cap = input.max_tokens || input.max_output_tokens; if (!env.BUDGET || !cap || spentOn === today()) throw used();
    const est = price(id, JSON.stringify(input).length / 3.5, cap), g = await ask({ cost: est }).catch(() => ({ ok: false })); if (g.full) spentOn = today(); if (!g.ok) throw used();
    let timer; const giveBack = (n) => (n > 0 ? ask({ back: n }).catch(() => {}) : null);
    try {
      const out = await Promise.race([env.AI.run(id, input), new Promise((_, no) => { timer = setTimeout(() => no(new Error("the model took too long")), LONG); })]), u = out?.usage, real = u && price(id, u.prompt_tokens ?? u.input_tokens ?? 0, u.completion_tokens ?? u.output_tokens ?? 0);
      if (real) await giveBack(est - real); return out;
    } catch (e) { if (/4006|allocation/.test(String(e?.message || e))) await giveBack(est); throw e; } finally { clearTimeout(timer); }
  };
  return { ...env, AI: { run } };
}
// a request body as text, or null when it is over the limit; a caller that states no length is read piece by piece
export async function bodyOf(request, max = 20000) {
  if (Number(request.headers.get("content-length")) > max) return null; if (!request.body) return "";
  const r = request.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > max) { await r.cancel().catch(() => {}); return null; } parts.push(value); }
  const all = new Uint8Array(n); let i = 0; for (const p of parts) { all.set(p, i); i += p.length; } return new TextDecoder().decode(all);
}
