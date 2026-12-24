// Reads a forecast check out of a plain question (place, day or days, forecast figures, tolerance) and scores it
// against the record. No model: the figures come from the question, the observations from the record, the rest is
// subtraction. Returns null when the question is not one it can read with certainty.
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const M = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?", WD = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\\.?,?";
const N = "([-−–]?\\d+(?:\\.\\d+)?)";
const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const mi = (s) => MON.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const num = (s) => +String(s).replace(/[−–]/, "-");
const r1 = (x) => Math.round(x * 10) / 10 + 0;
const f1 = (x) => (Object.is(x, -0) ? 0 : x).toFixed(1);
const sg = (x) => (x > 0 ? "+" : "") + f1(x);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function datesIn(text) {
  const s = String(text || ""), out = []; let m;
  const add = (d, i) => { if (!Number.isNaN(Date.parse(d)) && !out.some((x) => x.d === d)) out.push({ d, i }); };
  for (m of s.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)) add(iso(m[1], m[2], m[3]), m.index);
  for (m of s.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${M},? (20\\d\\d)\\b`, "gi"))) add(iso(m[3], mi(m[2]), m[1]), m.index);
  for (m of s.matchAll(new RegExp(`\\b${M} (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d\\d)\\b`, "gi"))) add(iso(m[3], mi(m[1]), m[2]), m.index);
  return out.sort((a, b) => a.i - b.i).map((x) => x.d);
}

// a date that is not on the calendar ("30 February 2024", "2025-13-01"), as the question wrote it, or null
export function noSuchDate(text) {
  const s = String(text || ""), M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], N = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:[a-z]{0,6}\\.?)", top = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (const m of s.matchAll(/(?<![\w./-])((?:19|20)\d\d)-(\d\d)-(\d\d)(?![\w/-])/g)) if (+m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > top(+m[1], +m[2])) return m[0];
  for (const m of s.matchAll(new RegExp(`(?<![\\d.,-])(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${N},? ((?:19|20)\\d\\d)\\b`, "g"))) if (+m[1] < 1 || +m[1] > top(+m[3], M.indexOf(m[2]) + 1)) return m[0];
  for (const m of s.matchAll(new RegExp(`\\b${N} (\\d{1,2})(?:st|nd|rd|th)?,? ((?:19|20)\\d\\d)\\b`, "g"))) if (+m[2] < 1 || +m[2] > top(+m[3], M.indexOf(m[1]) + 1)) return m[0];
  return null;
}

const NOT_PLACE = new RegExp(`^(?:Issued|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|January|February|March|April|May|June|July|August|September|October|November|December|I|A|An|The|We|Our|My|It|Its|Is|Are|Was|Were|Did|Does|Do|Has|How|What|Which|When|Where|Who|Those|These|This|That|For|On|In|At|Of|To|And|Or|Please|Two|One|Three|Hit|Miss|Pass|Fail|Allow|Count|Treat|Give|List|Score|Place|Forecast|Forecasts|Verify|Verification|Check|Checking|Bias|Frost|Quality|Energy|Observed|Predicted|Post|ERA5|High|Low|Rain|Max|Min|Yes|No|If|C|F|UTC|GMT|Open-Meteo|Weather|Temperature|Celsius|Fahrenheit|GFS|ECMWF|ICON|MOS|NOAA|NCEP|DWD|GHCN|ERA|CSV|Using|Against|Our|Records?|Convert|Arranging|Planning|Reading|Setting|Organi[sz]ing|Retrospective|Curtailment|Parametric|Teaching|Grid|Logistics|Fleet|Need|Quick|Hi|Hello|Tonight|Tomorrow|Today|Current|Next|Daily|Celsius\\.)$`, "i");
const region = (cc) => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(cc); } catch { return cc; } };
// places named in the question, the likeliest first: "City, Country", "City (CC)", then "in/for/at City"
export function placesIn(text) {
  const s = String(text || "").replace(/(\p{Ll}{3}|\d[CF]?|°[CF]?|\b[CF])\. (?=\p{Lu}|\d)/gu, "$1 | ").replace(/\bPost-event review\b/g, "review"), W = "[\\p{Lu}][\\p{L}'’.-]*", RUN = `${W}(?: (?:de|la|del|es|of|the|upon|da|do|dos|al|el) ${W}| ${W})*`, out = [];
  const trim = (x) => { const w = x.replace(/[.,'’]+$/, "").split(" "); while (w.length && NOT_PLACE.test(w[0])) w.shift(); while (w.length && NOT_PLACE.test(w.at(-1))) w.pop(); return w.join(" "); };
  const add = (x) => { if (x && x.length > 2 && !out.includes(x)) out.push(x); };
  let m;
  for (m of s.matchAll(new RegExp(`(${RUN}) \\(([A-Z]{2})\\)`, "gu"))) { const a = trim(m[1]); if (a) add(`${a}, ${region(m[2])}`); }
  for (m of s.matchAll(new RegExp(`(${RUN}), (${RUN})`, "gu"))) { const a = trim(m[1]), b = trim(m[2]); if (a && b) add(`${a}, ${b}`); }
  for (m of s.matchAll(new RegExp(`(${RUN})(?:'s)? (?:weather|forecast|temperatures?|outlook)\\b`, "gu"))) if (!/^(?:The|Our|Weather|Current|Daily|Hourly|Official|Local|Archived|Tonight|Today|Tomorrow)\b/.test(m[1])) add(trim(m[1]));
  for (m of s.matchAll(new RegExp(`\\b(?:in|for|at|near|over|around|of|Place) (?:the |our )?(${RUN})`, "gu"))) add(trim(m[1]));
  const all = [...s.matchAll(new RegExp(`(${RUN})`, "gu"))], first = (x) => !x.index || /[.?!:|]\s*$/.test(s.slice(0, x.index)); for (m of [...all.filter((x) => !first(x)), ...all.filter(first)]) add(trim(m[1])); // a capital that only starts a sentence comes last
  return out.slice(0, 6);
}

const T = `${N}\\s*(?:°\\s*[CF]?|degrees?(?: [CF]\\b| Celsius| Fahrenheit)?|[CF]\\b)`;
const tempAfter = (s, words) => { const m = s.match(new RegExp(`\\b(?:${words})(?: temperature)?(?: of| was| is|:| at| forecast at| around| near)*\\s*${T}`, "i")); return m ? num(m[1]) : null; };

export function readCheck(text) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (s.length < 25 || s.length > 900) return null;
  const unit = /\d\s*°\s*F\b|\d\s*F\b|fahrenheit/i.test(s) ? "F" : "C";
  if (/\b(inch|inches|\d in\b)/i.test(s)) return null;
  const tolM = s.match(new RegExp(`(?:within|±|\\+/-|under|less than|inside (?:a|an)?|at (?:a|an)?|allow(?:ing)?|tolerance (?:is|of|:)?)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:°|degrees?|[CF]\\b)`, "i"));
  const tol = tolM ? +tolM[1] : null;
  const wetM = s.match(/(\d+(?:\.\d+)?)\s*mm(?: or more)?(?: as| is| wet| of rain counts| threshold)/i) || s.match(/(?:side of|at|wet means|wet or dry at)\s*(\d+(?:\.\d+)?)\s*mm/i);
  const wet = wetM ? +wetM[1] : 1;
  // several days, each with its own figure: "Mon 4 May 14.0; Tue 5 May 15.5"
  const year = (s.match(/\b(20\d\d)\b/) || [])[1], days = [];
  let m;
  for (m of s.matchAll(new RegExp(`\\b(?:${WD} )?(\\d{1,2}) ${M}:? ${N}(?!\\d*-|\\d* (?:Jan|Feb))(?=\\s*(?:°|C\\b|[;,.)]|$| \\())`, "gi"))) if (Math.abs(num(m[3])) < 140 && !/^20\d\d$/.test(m[3])) days.push({ d: iso(year, mi(m[2]), m[1]), f: num(m[3]) });
  if (year && days.length >= 2) {
    const el = /\b(lows?|min(?:imum|ima)?|overnight)\b/i.test(s) && !/\b(highs?|max(?:imum|ima)?)\b/i.test(s) ? "low" : /\b(highs?|max(?:imum|ima)?)\b/i.test(s) && !/\b(lows?|min(?:imum|ima)?|overnight)\b/i.test(s) ? "high" : null;
    if (!el) return null;
    const bias = /\b(bias|mean error|average|too (?:warm|cold)|worst|largest error)\b/i.test(s);
    if (!bias && tol == null) return null;
    return { kind: bias ? "bias" : "days", el, days, tol, unit };
  }
  const D = datesIn(s); if (D.length !== 1) return null;
  const d = D[0], base = { d, tol, unit, wet };
  const rainM = s.match(/\b(?:rain|precipitation)(?: of|:)?\s*(\d+(?:\.\d+)?)\s*mm/i) || s.match(/(\d+(?:\.\d+)?)\s*mm of (?:rain|precipitation)/i);
  const hi = tempAfter(s, "high|max(?:imum)?"), lo = tempAfter(s, "low|min(?:imum)?");
  if ([hi, lo, rainM].filter((x) => x != null).length >= 2 && tol == null && (hi != null || lo != null) && /\b(accurate|verif\w*|right|correct|hold|held|good|hit|close)\b/i.test(s)) { base.tol = 2; base.usual = true; } // the usual tolerance, named in the answer
  if ([hi, lo, rainM].filter((x) => x != null).length >= 2 && (base.tol != null || (hi == null && lo == null))) return { ...base, kind: "elements", hi, lo, rain: rainM ? +rainM[1] : null };
  // two forecasts of one figure, issued at different times
  const LEAD = "(three|two|four|five|seven|one|a|\\d+)[- ]days? (?:ahead|out|before|earlier|in advance)|(the day before|the previous day)";
  const L = [...s.matchAll(new RegExp(`${T}[^;.\\d]{0,20}?(?:${LEAD})`, "gi"))].map((x) => ({ f: num(x[1]), n: x[3] ? 1 : { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7 }[String(x[2]).toLowerCase()] || +x[2] }));
  if (L.length === 2 && L[0].n !== L[1].n && /\b(closer|better|worse|improve|more accurate)\b/i.test(s)) return { ...base, kind: "lead", el: /\b(lows?|min(?:imum|ima)?|overnight)\b/i.test(s) ? "low" : "high", L: L.sort((a, b) => a.n - b.n) };
  const temps = [...s.matchAll(new RegExp(T, "gi"))].map((x) => num(x[1]));
  if (/\b(freez\w*|froze|frost|below (?:0|zero))\b/i.test(s)) { const t = temps.filter((x, i) => !(x === 0 && /below 0/i.test(s) && temps.length > 1)); return t.length === 1 ? { ...base, kind: "frost", f: t[0] } : null; }
  if (/\b(rain|dry|wet|false alarm|precipitation)\b/i.test(s) && !temps.length) {
    const x = s.match(/(?:\(|about |for |of |forecast (?:of |at )?|said (?:about )?|expected )(\d+(?:\.\d+)?)\s*mm/i), dry = /\b(a dry day|as dry|no (?:meaningful |measurable )?rain|stay dry|dry\b)/i.test(s.replace(/wet\W{1,3}dry|rain\W{1,3}no-rain/gi, ""));
    if (x) return { ...base, kind: "rain", rain: +x[1] }; if (dry) return { ...base, kind: "rain", rain: null, dry: true }; return null;
  }
  if (temps.length && tol != null) { const t = temps.slice(); const i = t.lastIndexOf(tol); if (i >= 0) t.splice(i, 1); const u = [...new Set(t)]; if (u.length === 1) return { ...base, kind: "single", el: /\b(low|min(?:imum)?|overnight)\b/i.test(s) && !/\b(highs?|max(?:imum|ima)?)\b/i.test(s) ? "low" : "high", f: u[0] }; }
  return null;
}

const wd = (d) => { const x = new Date(`${d}T00:00:00Z`); return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][x.getUTCDay()]} ${x.getUTCDate()} ${cap(MON[x.getUTCMonth()])}`; };
const LN = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 7: "seven" };

// obs: { "2026-11-23": { high, low, rain } }
export function scoreCheck(c, obs) {
  const U = `°${c.unit}`, get = (d, k) => { const x = obs[d] && obs[d][k]; return x == null ? null : r1(x); };
  if (c.kind === "days" || c.kind === "bias") {
    const R = c.days.map((x) => ({ ...x, o: get(x.d, c.el) })); if (R.some((x) => x.o == null)) return null;
    for (const x of R) x.e = r1(x.f - x.o);
    const obsL = `Observed ${c.el}s: ${R.map((x) => `${wd(x.d)} ${f1(x.o)}`).join(", ")} ${U}.`, fig = { days: R.map((x) => ({ date: x.d, forecast: x.f, observed: x.o, error: x.e })) };
    if (c.kind === "bias") {
      const w = R.slice().sort((a, b) => Math.abs(b.e) - Math.abs(a.e))[0], b = r1(R.reduce((a, x) => a + x.e, 0) / R.length);
      return { answer: `${wd(w.d)} was worst (${sg(w.e)} ${U}). Mean error ${sg(b)} ${U}, so the run was ${b > 0 ? "too warm" : b < 0 ? "too cold" : "neither too warm nor too cold on average"}.`, verdict: b > 0 ? "too warm" : b < 0 ? "too cold" : "no bias", more: obsL, fig };
    }
    const ok = R.filter((x) => Math.abs(x.e) <= c.tol), no = R.filter((x) => Math.abs(x.e) > c.tol);
    return { answer: `${ok.length} of ${R.length} verified${ok.length ? `: ${ok.map((x) => wd(x.d)).join(", ")}` : ""}. ${no.length ? `Missed: ${no.map((x) => `${wd(x.d)} (${sg(x.e)} ${U})`).join(", ")}.` : "None missed."}`, verdict: `${ok.length} of ${R.length}`, more: obsL, fig };
  }
  const o = { high: get(c.d, "high"), low: get(c.d, "low"), rain: get(c.d, "rain") };
  if (c.kind === "elements") {
    const P = [], push = (k, f, u) => { if (f == null) return true; if (o[k] == null) return false; const ok = k === "rain" ? (f >= c.wet) === (o[k] >= c.wet) : Math.abs(r1(f - o[k])) <= c.tol; P.push({ k, f, o: o[k], ok, u }); return true; };
    if (!push("high", c.hi, U) || !push("low", c.lo, U) || !push("rain", c.rain, "mm")) return null;
    const n = P.filter((x) => x.ok).length;
    if (c.usual) return { answer: `${n === P.length ? "Yes, accurate" : n ? "Partly" : "No"}, taking 2 ${U} as close: ${P.map((x) => `the ${x.k} was ${f1(x.o)} ${x.u} against ${f1(x.f)} forecast`).join(", ")}.`, verdict: `${n} of ${P.length} passed`, more: "", fig: { elements: P.map((x) => ({ element: x.k, forecast: x.f, observed: x.o, pass: x.ok })) } };
    return { answer: `${cap(P.map((x) => `${x.k} ${x.ok ? "passed" : "failed"} (${f1(x.o)} ${x.u} observed)`).join(", "))}.`, verdict: `${P.filter((x) => x.ok).length} of ${P.length} passed`, more: "", fig: { elements: P.map((x) => ({ element: x.k, forecast: x.f, observed: x.o, pass: x.ok })) } };
  }
  if (c.kind === "lead") {
    const x = o[c.el]; if (x == null) return null; const [a, b] = c.L.map((l) => ({ ...l, e: Math.abs(r1(l.f - x)), name: `${LN[l.n] || l.n}-day` }));
    const at = (l) => `${f1(l.e)} ${U} at ${LN[l.n] || l.n} day${l.n > 1 ? "s" : ""}`;
    return { answer: a.e === b.e ? `Neither was closer: the ${c.el} was ${f1(x)} ${U}, and both forecasts were ${f1(a.e)} ${U} off.` : `The ${(a.e < b.e ? a : b).name} forecast. The ${c.el} was ${f1(x)} ${U}: errors were ${at(a)} and ${at(b)}.`, verdict: a.e === b.e ? "tie" : `${(a.e < b.e ? a : b).name} forecast`, more: "", fig: { observed: x } };
  }
  if (c.kind === "frost") {
    if (o.low == null) return null; const z = c.unit === "F" ? 32 : 0, fr = o.low < z, ff = c.f < z;
    return { answer: `${fr ? "Yes, it froze" : "No, it did not freeze"}: the low was ${f1(o.low)} ${U}, so the ${ff ? "freeze" : "no-freeze"} forecast (${f1(c.f)} ${U}) was ${fr === ff ? "right" : "wrong"}.`, verdict: fr ? "froze" : "did not freeze", more: "", fig: { observed_low: o.low } };
  }
  if (c.kind === "rain") {
    if (o.rain == null) return null; const wf = c.dry ? false : c.rain >= c.wet, wo = o.rain >= c.wet;
    const v = wf && wo ? "Hit (rain forecast, rain fell)" : wf ? "False alarm (rain forecast, none of note fell)" : wo ? "Miss (dry forecast, but it rained)" : "Correct dry call";
    return { answer: `${v}: ${f1(o.rain)} mm was recorded, against ${c.rain == null ? "a dry forecast" : `${f1(c.rain)} mm forecast`}.`, verdict: v.split(" (")[0], more: "", fig: { observed_mm: o.rain } };
  }
  const x = o[c.el]; if (x == null) return null; const e = r1(c.f - x), ok = Math.abs(e) <= c.tol;
  return { answer: `${ok ? "Yes, it verified" : "No, it missed"}: the ${c.el} was ${f1(x)} ${U}, so ${f1(c.f)} ${U} was ${e === 0 ? "exact" : `${f1(Math.abs(e))} ${U} ${e > 0 ? "too warm" : "too cold"}`}, ${ok ? "inside" : "outside"} ${c.tol} ${U}.`, verdict: ok ? "verified" : "missed", more: "", fig: { observed: x, error: e } };
}
