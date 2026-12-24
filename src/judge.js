// Shared by the Part 2 miners: a question that carries its own evidence (a scenario, a table, figures, a record excerpt)
// is answered from that evidence plus whatever the miner's own live read found. A language model does the reading and
// the arithmetic; it is told to use only the facts given (question + live read) and never to invent figures.
// Copied into each app as src/judge.js (tools/sync_judge.sh); edit here.

const GENERAL = [
  /\|\s*:?-{3,}/, // a pasted table
  /\b(excerpt|snapshot|captured|scenario|hypothetical|suppose|assume|given that|given the|the following|for example)\b/i,
  /\b(returns?|returned|responds? with)\s+(an?\s+)?(http\s*)?(status\s*)?[1-5]\d\d\b/i, /\bHTTP\s*[1-5]\d\d\b/i,
  /\bwhat should (the|a|an|my|our|your|we|i)\b/i, /\bhow should (the|a|an|my|our|your|we|i)\b/i,
  /\b(should (we|i|the|they|it)|is (this|it) (a )?(true|false|real|valid|likely)|which of|explain why|why (is|does|would))\b/i,
  /\b(compute|calculate|work out|determine)\b/i,
  /\{\s*"[a-z_]+"\s*:/i, // a pasted JSON object
];

export function isScenario(q, extra = [], { minLen = 90 } = {}) {
  const text = [q.query, q.q, q.question].filter(Boolean).join(" ");
  if (!text) return false;
  let hits = 0;
  for (const re of [...GENERAL, ...extra]) if (re.test(text)) hits++;
  const numbers = (text.match(/\b\d[\d,.]*\b/g) || []).length;
  if (hits >= 1 && text.length > minLen) return true;
  return (numbers >= 5 && text.length > 140) || text.length > 260;
}

function lastJson(text) {
  const s = String(text || "");
  for (let i = s.lastIndexOf("{"); i >= 0; i = s.lastIndexOf("{", i - 1)) {
    const end = s.lastIndexOf("}");
    for (let j = end; j > i; j = s.lastIndexOf("}", j - 1)) {
      try { return JSON.parse(s.slice(i, j + 1)); } catch { /* try a shorter span */ }
    }
  }
  return null;
}
function textOf(out) {
  if (!out) return "";
  if (typeof out.response === "string") return out.response;
  if (out.choices && out.choices[0] && out.choices[0].message) return out.choices[0].message.content || "";
  if (Array.isArray(out.output)) return out.output.filter((o) => o.type === "message").flatMap((o) => o.content || []).map((c) => c.text || "").join("\n");
  return typeof out === "string" ? out : "";
}

// system: the domain rules; fields: the JSON fields wanted besides "answer" (a short description string)
export async function judge(ai, { system, fields, question, liveRead }) {
  const t0 = Date.now();
  const format = `Reply with one JSON object and nothing else: {${fields}, "answer": "<1 or 2 short sentences: the verdict first, then only the deciding figure or reason from the evidence (no sources, timestamps, caveats or advice the question did not ask for)>"}`;
  const user = `${liveRead ? `Live read by this service just now (authoritative for current facts; say so when you use it):\n${liveRead}\n\n` : "Live read: none was made for this question. Answer from the question's own data and the rules; do not claim a live check.\n\n"}Question:\n${question.slice(0, 2500)}\n\n${format}`;
  let text = "", model = "";
  try {
    const out = await ai.run("@cf/openai/gpt-oss-120b", { instructions: system, input: user, reasoning: { effort: "medium" }, max_output_tokens: 900 });
    text = textOf(out); model = "gpt-oss-120b";
  } catch { /* second model below */ }
  if (!text) {
    try {
      const out = await ai.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", { messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 800, temperature: 0.1 });
      text = textOf(out); model = "llama-3.3-70b";
    } catch (e) {
      return { ok: false, error: String(e).slice(0, 120), ms: Date.now() - t0 };
    }
  }
  const j = lastJson(text);
  if (j && j.answer) return { ok: true, json: j, model, ms: Date.now() - t0 };
  const plain = String(text || "").trim().slice(0, 1500);
  return plain ? { ok: true, json: { answer: plain }, model, ms: Date.now() - t0 } : { ok: false, error: "empty reply", ms: Date.now() - t0 };
}
