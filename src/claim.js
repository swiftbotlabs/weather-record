// Reads any "was this forecast right?" question: which day it is valid for (not the day it was issued), which figures
// were forecast, which were recorded if the question says so, and which tolerance counts. The scoring is arithmetic.
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], M = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?";
const iso = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, mi = (s) => MON.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const r1 = (x) => Math.round(x * 10) / 10 + 0, r2 = (x) => Math.round(x * 100) / 100 + 0, one = (s) => String(s || "").replace(/\s+/g, " ").trim();
const longDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());

// every date with its place in the text
function dated(s) {
  const L = []; let m; const add = (d, i, e, stamp) => { if (!Number.isNaN(Date.parse(d))) L.push({ d, i, e, stamp }); };
  for (m of s.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)(T\d\d(?::?\d\d)?Z?)?/g)) add(iso(m[1], m[2], m[3]), m.index, m.index + m[0].length, !!m[4]);
  for (m of s.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${M},? (20\\d\\d)\\b`, "gi"))) add(iso(m[3], mi(m[2]), m[1]), m.index, m.index + m[0].length);
  for (m of s.matchAll(new RegExp(`\\b${M} (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d\\d)\\b`, "gi"))) add(iso(m[3], mi(m[1]), m[2]), m.index, m.index + m[0].length);
  return L.sort((a, b) => a.i - b.i);
}
const ISSUE = /\b(issued?|issuance|run|runs|initiali[sz]ed|init|released|published|asked|retrieved|accessed|captured|as of|made on|dated)\b/i;
// the days a question is about, leaving out the days a forecast was issued or a page was read
export function validDays(text) {
  const s = one(text), D = dated(s), keep = [];
  D.forEach((x, k) => { const seg = s.slice(k ? D[k - 1].e : Math.max(0, x.i - 90), x.i), m = [...seg.matchAll(new RegExp(ISSUE.source, "gi"))].at(-1), after = m ? seg.slice(m.index) : ""; if (x.stamp || (m && !/\b(valid|verif\w*|target\w*)\b/i.test(after) && !/\bfor\b[^,;.]*$/i.test(after.replace(/^\w+/, "")) && after.length < 60)) return; if (!keep.includes(x.d)) keep.push(x.d); });
  return keep;
}
const HI = "daytime (?:high|max\\w*)|highs?|highest|max(?:imum)?|tmax|temp_max|hottest|top|peak|reach|hit", LO = "overnight(?: low)?|lows?|lowest|min(?:imum)?|tmin|temp_min|coldest|bottom";
const U = "(°\\s*[CF]\\b|degrees? (?:C\\b|F\\b|Celsius|Fahrenheit)|C\\b|F\\b|celsius|fahrenheit|mm\\b|millimet\\w+|cm\\b|in(?:ch(?:es)?)?\\b|km\\/h|kph|kmh|m\\/s|mph|knots?|kt\\b|°|degrees?)";
const unitKind = (u) => (/^°?\s*(?:c|celsius)$|c$|celsius/i.test(u) && !/mm|inch/i.test(u) ? "C" : /f$|fahrenheit/i.test(u) ? "F" : /^mm|^millim/i.test(u) ? "mm" : /^cm/i.test(u) ? "cm" : /^in/i.test(u) ? "in" : /^(km|kph)/i.test(u) ? "km/h" : /^m\/s/i.test(u) ? "m/s" : /^mph/i.test(u) ? "mph" : /^k/i.test(u) ? "kt" : "deg");
const TOL = /(?:within|±|\+\/-|\+-|tolerance(?: is| of|:)?|allows?|allowing|allowed|inside|no more than|under|less than|larger of|or|plus or minus|holds? within)\s*(?:a |an |the )?(?:±\s*)?$/i;
// the figures of one stretch of text: [{ k: high|low|rain|wind|gust, v, u }]
export function quantities(t, deg = "C") {
  const L = [], R = [...t.matchAll(new RegExp(`(?<![\\d.\\w-])([-−–]?\\d+(?:\\.\\d+)?)\\s*${U}`, "gi"))].map((m) => ({ m, v: +m[1].replace(/[−–]/, "-"), u: unitKind(m[2].trim()), a: m.index, e: m.index + m[0].length }));
  R.forEach((q, i) => {
    if (q.u === "in" && !(/\./.test(q.m[1]) || /inch/i.test(q.m[2]) || /\b(rain|precip\w*)\b/i.test(t.slice(Math.max(0, q.a - 60), q.a)))) return;
    const pre = t.slice(Math.max(i ? R[i - 1].e : 0, q.a - 90), q.a), post = t.slice(q.e, Math.min(i + 1 < R.length ? R[i + 1].a : t.length, q.e + 50));
    if (TOL.test(pre) || /^\s*(?:\([^)]*\)\s*)?(?:tolerance|of tolerance|or (?:more|less|over)|cut-?off|threshold|warmer|colder|too|either way|margin)/i.test(post)) return;
    let k; if (q.u === "mm" || q.u === "in" || q.u === "cm") k = q.u === "cm" || /\bsnow/i.test(pre + post.slice(0, 12)) ? "snow" : "rain"; else if (["km/h", "m/s", "mph", "kt"].includes(q.u)) k = /\bgust/i.test(pre.slice(-40) + post.slice(0, 14)) ? "gust" : "wind"; else {
      const back = (re) => { const x = [...pre.matchAll(new RegExp(`\\b(?:${re})\\b`, "gi"))].at(-1); return x ? x.index : -1; }, fwd = (re) => { const x = post.split(/[.;]/)[0].match(new RegExp(`\\b(?:${re})\\b`, "i")); return x ? x.index : 999; }, bh = back(HI), bl = back(LO), fh = fwd(HI), fl = fwd(LO);
      if (/\b(mean|average) (?:daily )?temp/i.test(pre) && bh < 0 && bl < 0) return; k = bh >= 0 || bl >= 0 ? (bl > bh ? "low" : "high") : fh < 999 || fl < 999 ? (fl < fh ? "low" : "high") : "high"; if (q.u === "deg") q.u = deg; }
    if (!L.some((x) => x.k === k)) L.push({ k, v: q.v, u: q.u });
  });
  return L;
}
const TOC = (v, u) => (u === "F" ? (v - 32) / 1.8 : v), TOMM = (v, u) => (u === "in" ? v * 25.4 : u === "cm" ? v * 10 : v), TOKMH = (v, u) => (u === "mph" ? v * 1.609344 : u === "m/s" ? v * 3.6 : u === "kt" ? v * 1.852 : v);
const base = (x) => ({ ...x, b: x.k === "rain" || x.k === "snow" ? TOMM(x.v, x.u) : x.k === "wind" || x.k === "gust" ? TOKMH(x.v, x.u) : TOC(x.v, x.u) });
const KINDS = [["high", /\b(highs?|max(?:imum)?(?:[- ]temp\w*)?(?! (?:wind|gust|precip|rain))|daytime|highest|hottest|warmest)\b/i], ["low", /\b(lows?|min(?:imum)?(?:[- ]temp\w*)?|overnight|lowest|coldest)\b/i], ["rain", /\b(rain\w*|precip\w*|wet|dry)\b/i], ["wind", /\b(winds?|gusts?)\b/i]];

// null when the question holds no forecast to check, or not exactly one day
export function readClaim(text) {
  const s = one(text).replace(/\(?-?\d{1,3}(?:\.\d+)?\s*°\s*[NS]\s*,?\s*-?\d{1,3}(?:\.\d+)?\s*°\s*[EW]\)?|\(-?\d{1,3}\.\d+\s*,\s*-?\d{1,3}\.\d+\)/g, " "); if (s.length < 25) return null; const days = validDays(s); if (days.length !== 1) return null;
  if (!/\b(forecast\w*|predict\w*|project\w*|call(?:ed)? (?:for|of)|expected|supposed\w*|claim\w*|said|anticipat\w*|verif\w*|day-ahead|hindcast|outlook|estimated?|would (?:be|reach|hit))\b/i.test(s)) return null;
  if (/\b(two|three|four|five|seven|\d+)[- ]days? (?:out|ahead|before)\b[^.]*\b(?:the day before|days? (?:out|ahead|before))\b|\b(two|both|several|three) (?:forecasts|models)\b/i.test(s)) return null; // two forecasts of one figure: the other reader does those
  const deg = /°\s*F\b|\d\s*F\b|fahrenheit/i.test(s) && !/°\s*C\b|\d\s*C\b|celsius/i.test(s) ? "F" : "C";
  // what the question itself says was recorded
  let body = s, obs = null; const ob = s.match(/(?:\b(?:recorded|observed|actual|measured|station|archive|reanalysis)\b[^:]{0,120}?|\bhas these (?:readings|values|figures)\b[^:]{0,80}?|\bobservations?(?: for[^:]{0,60})?):\s*((?:[^.]|\.(?=\d))+)/i); if (ob && !/\b(?:snapshot|as issued|predict\w*|forecast\w*|project\w*|said|valid)\b/i.test(ob[0])) { const q = quantities(ob[1], deg).map(base); if (q.length) { obs = q; body = s.replace(ob[0], " "); } }
  // the rules: everything from "Rule:" on, and any clause that speaks of a tolerance
  const RX = /\b(?:Rule|Rules)\s*:.*$/i, rules = [], ru = body.match(RX); if (ru) { rules.push(ru[0]); body = body.replace(RX, " "); }
  body = body.replace(/\([^()]*\b(?:within|rain\/no-rain|wet\/dry|±)[^()]*\)/gi, (m) => { rules.push(m); return " "; }); body = body.replace(/(?:^|(?<=[.?!;]\s))[^.?!;]*(?:\b(?:tolerance|contract allows|we allow|allow(?:ing|s)? |cut-?offs?|counts? as|holds? within|whichever is larger|rain\/no-rain)\b)(?:[^.?!;]|\.(?=\d))*/gi, (m) => { rules.push(m); return quantities(m, deg).length && !/tolerance|allow|cut-?off/i.test(m.slice(0, 60)) ? m : /forecast|predict|\bvalid\b/i.test(m) ? m : " "; });
  const all = `${rules.join(" ")} ${s}`;
  // a pasted snapshot after the question: the question in front says which of its figures is meant
  const at = body.search(/\b(?:forecast as issued|(?:issued |archived )?forecast (?:snapshot|\(open-meteo)|snapshot \(|csv:|valid 20\d\d)/i), head = at > 20 ? body.slice(0, at) : body, snap = at > 20 ? body.slice(at) : "";
  let F = []; const csv = snap.match(/\bcsv:\s*([a-z_,\d]+)\s+([\w.,:+-]+)/i); if (csv) { const h = csv[1].split(","), v = csv[2].split(","), g = (re) => { const i = h.findIndex((x) => re.test(x)); return i >= 0 && Number.isFinite(+v[i]) ? +v[i] : null; }; for (const [k, re, u] of [["high", /max/i, "C"], ["low", /min/i, "C"], ["rain", /precip|rain/i, "mm"], ["wind", /wind/i, "km/h"]]) { const x = g(re); if (x != null) F.push({ k, v: x, u }); } }
  else F = quantities(snap ? snap.slice(Math.max(0, snap.search(/\bvalid\b/i))) : body, deg);
  if (snap && F.length) { const asked = KINDS.filter(([, re]) => re.test(head)).map(([k]) => k), G = F.filter((x) => asked.includes(x.k) || (x.k === "gust" && asked.includes("wind"))); if (G.length) F = G; }
  // rain or a dry day forecast without an amount
  if (!F.some((x) => x.k === "rain") && !snap) { const c = head.replace(/rain\W{1,3}no-rain|wet\W{1,3}dry|(?:dry|wet) (?:if|when|means|day means)/gi, " ").replace(/[^.?!]*\?/g, (q) => (/\b(forecast|predict|call|said)/i.test(q) ? q.replace(/,? (?:and )?did it rain\?/i, " ") : " ")); if (/\b(no|without) (?:rain|precipitation)\b|\b(?:stay|a|,|and|be|was|:) ?dry\b/i.test(c)) F.push({ k: "rain", v: 0, u: "mm", dry: true }); else if (/(?:\band|\bwith|,)\s+(?:some |light |heavy )?(?:rain|showers)\b|\b(?:forecast|predicted|called for|expected|said) (?:some |light |heavy )?rain\b/i.test(c) && !/chance of rain/i.test(c)) F.push({ k: "rain", v: null, u: "mm", wet: true }); }
  F = F.map(base).filter((x) => x.k !== "snow"); if (!F.length) return null;
  const n = "(\\d+(?:\\.\\d+)?)", tm = all.match(new RegExp(`(?:within|±|\\+/-|tolerance(?: is| of|:)?|plus or minus|no more than|allow(?:s|ed|ing)?)\\s*(?:a |of )?(?:±\\s*)?${n}\\s*(°\\s*[CF]?|degrees?(?: [CF]\\b| Celsius| Fahrenheit)?|[CF]\\b)`, "i")) || all.match(new RegExp(`${n}\\s*(°\\s*[CF]?|degrees?(?: [CF]\\b| Celsius| Fahrenheit)?|[CF]\\b)\\s*(?:\\([^)]*\\)\\s*)?(?:of )?(?:tolerance|either way|margin)`, "i")), tF = tm && (/f/i.test(tm[2].replace(/of/i, "")) || (!/c/i.test(tm[2]) && deg === "F")), tolC = tm ? +tm[1] / (tF ? 1.8 : 1) : null;
  const wm = all.match(new RegExp(`within ${n}\\s*(km/h|kph|mph|m/s|knots?|kt)`, "i")), windTol = wm ? TOKMH(+wm[1], unitKind(wm[2])) : null, wet = +(all.match(new RegExp(`(?:no-rain at|dry at|under|at least|wet means|wet is|cut-?off (?:of|at)|threshold (?:of|at))\\s*${n}\\s*mm`, "i")) || [])[1] || 1;
  const pc = all.match(new RegExp(`${n}\\s*(?:%|percent) of the forecast (?:amount )?(?:or|and) ${n}\\s*mm`, "i")), lg = all.match(new RegExp(`larger of ${n}\\s*mm and (half|${n}\\s*%)`, "i")), cls = all.match(/cut-?offs?\s*((?:\d+(?:\.\d+)?\s*mm[, and]*){2,})/i), rm = all.match(new RegExp(`within ${n}\\s*mm\\b`, "i")) || all.match(new RegExp(`±\\s*${n}\\s*mm\\b`, "i"));
  // "1 mm wet-day limit": rain is judged as wet or dry, whatever the amounts
  const wd = all.match(new RegExp(`${n}\\s*mm (?:(?:wet|rain|rainy)[- ]day|wet[-/ ]?(?:or[- ])?dry) (?:limit|threshold|rule|line|cut-?off|test)`, "i")) || all.match(new RegExp(`(?:wet|rain|rainy)[- ]days? (?:limit|threshold|rule|line|cut-?off|is|are|means?|at|from|if|when|starts?|counts?|begins?)(?: at| of| is| from|:)*(?: at least)? ${n}\\s*mm`, "i")) || all.match(new RegExp(`\\b${n}\\s*mm(?: or more)? (?:counts?|is counted|counted) as (?:a )?(?:rain|wet)`, "i")) || all.match(new RegExp(`\\bwet (?:means|is|=|at|from)(?: at least| from)? ${n}\\s*mm`, "i")) || all.match(new RegExp(`(?:wet|rain)\\W{1,3}(?:or[ -])?(?:dry|no-rain)(?: side of| at| from| above| line at| test at)(?: at least)? ${n}\\s*mm`, "i")) || all.match(new RegExp(`\\bcount ${n}\\s*mm(?: or more)? as (?:a )?(?:rain|wet)`, "i"));
  const rainRule = wd && !cls && !pc && !lg && !rm ? { kind: "wetday", wet: +wd[1] } : cls ? { kind: "class", cuts: cls[1].match(/\d+(?:\.\d+)?/g).map(Number) } : pc ? { kind: "share", pct: +pc[1], floor: +pc[2] } : lg ? { kind: "band", floor: +lg[1], pct: lg[2] === "half" ? 50 : +lg[3], wet } : rm ? { kind: "abs", mm: +rm[1] } : { kind: "band", floor: 2, pct: 50, wet };
  const src = /\b(USW\d{8}|US[CR1]\w{8})\b/.exec(s) || (/\b(?:station|KABQ|ICAO|METAR|ASOS|GHCN)\b/i.test(s) ? /\b(K[A-Z]{3})\b/.exec(s) : null), station = !!src || /\b(weather stations?|station observations?|stations? measured|NOAA'?s? daily|GHCN|METAR|observed at the airport)\b/i.test(s);
  return { d: days[0], F, obs, tolC, usual: tolC == null, windTol: windTol ?? 10, usualWind: windTol == null, rainRule, station, sid: src ? src[1] : null, era5: /\bERA5\b/.test(s) && !/open-meteo (?:historical )?archive|historical archive/i.test(s), showF: F.some((x) => x.u === "F"), showIn: F.some((x) => x.u === "in"), inC: /records? (?:are|is) in °?C|check in millimet/i.test(s) };
}

const NAME = { high: "high", low: "low", rain: "precipitation", wind: "maximum wind", gust: "peak gust" };
// o: { high, low, rain, wind, gust } in °C, mm and km/h
export function scoreClaim(c, o, place, sourceName) {
  const T = (b) => (c.showF ? (c.inC ? `${r1(b)} °C (${r1(b * 1.8 + 32)} °F)` : `${r1(b * 1.8 + 32)} °F (${r1(b)} °C)`) : `${r1(b)} °C`), MM = (b) => (c.showIn ? `${r2(b / 25.4)} in (${r1(b)} mm)` : `${r1(b)} mm`), W = (b) => `${r1(b)} km/h`, dT = (e) => (c.showF ? `${r1(e * 1.8)} °F (${r1(e)} °C)` : `${r1(e)} °C`);
  const P = []; for (const x of c.F) { const v = o[x.k]; if (!Number.isFinite(v)) return null; let ok, txt; const tol = c.tolC ?? 2;
    if (x.k === "high" || x.k === "low") { const e = r2(x.b - v); ok = Math.abs(e) <= tol + 0.051; txt = `the ${x.k} was ${T(v)} against ${T(x.b)} forecast, ${Math.abs(e) < 0.05 ? "no error" : `${dT(Math.abs(e))} too ${e > 0 ? "warm" : "cold"}`}`; P.push({ k: x.k, f: r1(x.b), o: r1(v), e: r1(e), ok, txt }); }
    else if (x.k === "wind" || x.k === "gust") { const e = r1(x.b - v); ok = Math.abs(e) <= c.windTol + 0.051; P.push({ k: x.k, f: r1(x.b), o: r1(v), e, ok, txt: `the ${NAME[x.k]} was ${W(v)} against ${W(x.b)} forecast, ${Math.abs(e)} km/h too ${e > 0 ? "strong" : "weak"}`.replace(/, 0 km\/h too \w+/, ", no error") }); }
    else { const R = c.rainRule, w = R.wet ?? 1, wo = v >= w; if (x.dry || x.wet) { ok = x.dry ? !wo : wo; P.push({ k: "rain", f: x.dry ? "dry" : "rain", o: r1(v), ok, txt: `${MM(v)} of precipitation fell against ${x.dry ? "a dry forecast" : "a forecast of rain"}` }); continue; }
      const e = x.b - v, lim = R.kind === "share" ? Math.max((R.pct / 100) * x.b, R.floor) : R.kind === "abs" ? R.mm : null; let why = "";
      if (R.kind === "class") { const g = (m) => R.cuts.filter((q) => m >= q).length; ok = g(x.b) === g(v); const nm = (m) => { const i = g(m); return i === 0 ? `under ${R.cuts[0]} mm` : i === R.cuts.length ? `${R.cuts.at(-1)} mm or more` : `${R.cuts[i - 1]} to ${R.cuts[i]} mm`; }; why = ok ? ` (both in the class ${nm(v)})` : ` (class ${nm(v)}, not ${nm(x.b)})`; }
      else if (R.kind === "band") { const L = Math.max(R.floor, (R.pct / 100) * v), wf = x.b >= w; ok = wf === wo && (!wf || Math.abs(e) <= L + 0.05); why = wf !== wo ? "" : wf ? ` (allowed: ${r1(L)} mm)` : ""; } else if (lim != null) { ok = Math.abs(e) <= lim + 0.05; why = ` (allowed: ${r1(lim)} mm)`; } else { ok = (x.b >= w) === wo; if (R.kind === "wetday") why = ok ? ` (${wo ? "wet" : "dry"} in both at ${w} mm)` : ` (${wo ? "wet" : "dry"}, not ${wo ? "dry" : "wet"}, at ${w} mm)`; }
      P.push({ k: "rain", f: r1(x.b), o: r1(v), e: r1(e), ok, txt: `the precipitation was ${MM(v)} against ${MM(x.b)} forecast${Math.abs(e) >= 0.05 ? `, ${MM(Math.abs(e))} ${e > 0 ? "too much" : "too little"}` : ""}${why}` }); } }
  const n = P.filter((p) => p.ok).length, temps = P.some((p) => p.k === "high" || p.k === "low"), verdict = n === P.length ? "verified" : n ? "partly verified" : "not verified";
  const lead = n === P.length ? "Yes, the forecast verified" : n ? "Partly verified" : "No, the forecast did not verify", tolTxt = temps ? ` (tolerance${c.usual ? " taken" : ""}: ${c.showF ? (c.inC || !c.usual ? `${r1((c.tolC ?? 2) * 1.8)} °F (${r1(c.tolC ?? 2)} °C)` : "2 °C") : `${r1(c.tolC ?? 2)} °C`})` : "";
  const part = n && n < P.length ? P.map((p) => `${p.txt} (${p.ok ? "held" : "missed"})`) : P.map((p) => p.txt);
  return { verdict, parts: P, answer: `${lead}${tolTxt}: in ${place} on ${longDay(c.d)} ${part.join("; ")}.${sourceName ? ` Observed: ${sourceName}.` : ""}` };
}
export { longDay, cap };
