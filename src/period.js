// Period parser: turns the phrases people use ("last 12 months", "Q3 2025", "since 2024-01-01", "November 2026",
// "2024-01-01 to 2024-12-31", "year to date", "FY2024") into an inclusive UTC date window [from, to].
// Unreadable text falls back to the trailing 12 months, and the answer says that it did.

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, eighteen: 18, twenty: 20, thirty: 30, ninety: 90, a: 1, an: 1, couple: 2, few: 3, several: 6 };

const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const day = (y, m, d) => new Date(Date.UTC(y, m, d));
const endOfMonth = (y, m) => day(y, m + 1, 0);
const monthIndex = (s) => MONTHS.findIndex((m) => m.startsWith(s.slice(0, 3).toLowerCase()));
const yr = (s) => { const n = Number(s); return s.length === 2 ? 2000 + n : n; };

function parseDate(s) {
  s = s.trim().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/,/g, "");
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return day(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // US style m/d/yyyy
  if (m) return day(+m[3], +m[1] - 1, +m[2]);
  m = s.match(new RegExp(`^${MON_RE}\\.? (\\d{1,2}) (\\d{4})$`, "i"));
  if (m) return day(+m[3], monthIndex(m[1]), +m[2]);
  m = s.match(new RegExp(`^(\\d{1,2}) ${MON_RE}\\.? (\\d{4})$`, "i"));
  if (m) return day(+m[3], monthIndex(m[2]), +m[1]);
  return null;
}

// A bound: a full date, a month, a quarter or a year. Returns [start, end] of that unit.
function parseUnit(s) {
  s = s.trim().toLowerCase().replace(/^(the|end of|start of|beginning of)\s+/, "");
  const d = parseDate(s);
  if (d) return [d, d];
  let m = s.match(new RegExp(`^${MON_RE}\\.?\\s+(\\d{4})$`, "i"));
  if (m) { const y = +m[2], mi = monthIndex(m[1]); return [day(y, mi, 1), endOfMonth(y, mi)]; }
  m = s.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return [day(+m[1], +m[2] - 1, 1), endOfMonth(+m[1], +m[2] - 1)];
  m = s.match(/^q([1-4])\s*(?:fy\s*)?(\d{4}|'?\d{2})$/) || s.match(/^(\d{4})\s*q([1-4])$/);
  if (m) { const [q, y] = /^q/.test(s) ? [+m[1], yr(m[2].replace("'", ""))] : [+m[2], +m[1]]; return [day(y, (q - 1) * 3, 1), endOfMonth(y, q * 3 - 1)]; }
  m = s.match(/^(?:fy|cy)?\s*'?(\d{4})$/);
  if (m) return [day(+m[1], 0, 1), day(+m[1], 11, 31)];
  return null;
}

export function parsePeriod(text, nowMs = Date.now()) {
  const now = new Date(nowMs);
  const today = day(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const raw = String(text || "").trim();
  const s = raw.toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ");
  const out = (from, to, label, assumed = false) => {
    if (to > today) to = today;
    if (from > to) [from, to] = [to, from];
    return { from: ymd(from), to: ymd(to), label, assumed, input: raw };
  };
  const back = (n, unit) => {
    const d = new Date(today);
    if (unit.startsWith("day")) d.setUTCDate(d.getUTCDate() - n + 1);
    else if (unit.startsWith("week")) d.setUTCDate(d.getUTCDate() - 7 * n + 1);
    else if (unit.startsWith("month")) { d.setUTCMonth(d.getUTCMonth() - n); d.setUTCDate(d.getUTCDate() + 1); }
    else if (unit.startsWith("quarter")) { d.setUTCMonth(d.getUTCMonth() - 3 * n); d.setUTCDate(d.getUTCDate() + 1); }
    else { d.setUTCFullYear(d.getUTCFullYear() - n); d.setUTCDate(d.getUTCDate() + 1); }
    return d;
  };
  if (!s) return out(back(12, "month"), today, "the last 12 months (no period given)", true);

  // explicit ranges: "from A to B", "between A and B", "A to B", "A - B", "A through B"
  let m = s.match(/^(?:from |between )?(.+?)\s*(?: to | and | through | until | thru |\s-\s|\.\.)\s*(.+)$/);
  if (m && !/\b(last|past|previous|next)\b/.test(m[1])) {
    const a = parseUnit(m[1]);
    const b = /^(now|today|present|date)$/.test(m[2].trim()) ? [today, today] : parseUnit(m[2]);
    if (a && b) return out(a[0], b[1], `${ymd(a[0])} to ${ymd(b[1])}`);
  }
  m = s.match(/^(?:since|after|from|starting|beginning)\s+(.+)$/);
  if (m) { const a = parseUnit(m[1]); if (a) return out(a[0], today, `since ${ymd(a[0])}`); }
  m = s.match(/^(?:before|until|up to|prior to)\s+(.+)$/);
  if (m) { const b = parseUnit(m[1]); if (b) { const f = new Date(b[0]); f.setUTCFullYear(f.getUTCFullYear() - 1); return out(f, b[0], `the 12 months up to ${ymd(b[0])}`, true); } }

  // "3 days ago", "two weeks ago": that day
  m = s.match(/\b(\d+|[a-z]+) (day|week)s? ago\b/);
  if (m) { const n = /^\d+$/.test(m[1]) ? +m[1] : WORDNUM[m[1]]; if (n) { const d = new Date(today); d.setUTCDate(d.getUTCDate() - n * (m[2] === "week" ? 7 : 1)); return out(d, d, ymd(d)); } }
  // "last Monday", "on Friday": the most recent such day before today
  m = s.match(/\b(?:last|past|on|this|previous)?\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (m) { const want = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].indexOf(m[1]); const d = new Date(today); do { d.setUTCDate(d.getUTCDate() - 1); } while (d.getUTCDay() !== want); return out(d, d, `${m[1][0].toUpperCase()}${m[1].slice(1)} ${ymd(d)}`); }
  // trailing windows: "last 12 months", "past 30 days", "previous two quarters", "last month" (= previous calendar month)
  m = s.match(/\b(?:last|past|previous|prior|trailing|recent|over the last|in the last|within the last)\s+(\d+|[a-z]+)?\s*(day|week|month|quarter|year)s?\b/);
  if (m) {
    const nRaw = m[1];
    const n = nRaw ? (/^\d+$/.test(nRaw) ? +nRaw : WORDNUM[nRaw] || null) : null;
    const unit = m[2];
    if (n) return out(back(n, unit), today, `the last ${n} ${unit}${n > 1 ? "s" : ""}`);
    // bare "last month" / "last quarter" / "last year" = the previous calendar unit
    const y = today.getUTCFullYear(), mo = today.getUTCMonth();
    if (unit === "month") { const a = day(y, mo - 1, 1); return out(a, endOfMonth(a.getUTCFullYear(), a.getUTCMonth()), `last month (${MONTHS[a.getUTCMonth()][0].toUpperCase()}${MONTHS[a.getUTCMonth()].slice(1)} ${a.getUTCFullYear()})`); }
    if (unit === "quarter") { const q = Math.floor(mo / 3); const a = day(y, (q - 1) * 3, 1); return out(a, endOfMonth(a.getUTCFullYear(), a.getUTCMonth() + 2), `last quarter (Q${Math.floor(a.getUTCMonth() / 3) + 1} ${a.getUTCFullYear()})`); }
    if (unit === "year") return out(back(1, "year"), today, "the last 12 months");
    if (unit === "week") return out(back(1, "week"), today, "the last 7 days");
    if (unit === "day") return out(today, today, "today");
  }
  if (/\b(ytd|year to date|year-to-date|this year|so far this year|current year)\b/.test(s)) return out(day(today.getUTCFullYear(), 0, 1), today, `${today.getUTCFullYear()} to date`);
  if (/\b(this|current) quarter\b|\bqtd\b/.test(s)) { const q = Math.floor(today.getUTCMonth() / 3); return out(day(today.getUTCFullYear(), q * 3, 1), today, `Q${q + 1} ${today.getUTCFullYear()} to date`); }
  if (/\b(this|current) month\b|\bmtd\b/.test(s)) return out(day(today.getUTCFullYear(), today.getUTCMonth(), 1), today, "this month");
  if (/\b(this|current) week\b/.test(s)) return out(back(1, "week"), today, "the last 7 days");
  if (/\btoday\b/.test(s)) return out(today, today, "today");
  if (/\byesterday\b/.test(s)) { const d = new Date(today); d.setUTCDate(d.getUTCDate() - 1); return out(d, d, "yesterday"); }
  if (/\blast (fiscal|calendar) year\b|\bprior year\b/.test(s)) { const y = today.getUTCFullYear() - 1; return out(day(y, 0, 1), day(y, 11, 31), `calendar ${y}`); }

  // halves: "H1 2025", "first half of 2025"
  m = s.match(/\bh([12])\s*'?(\d{4}|\d{2})\b/) || s.match(/\b(first|second) half (?:of )?(\d{4})\b/);
  if (m) { const h = m[1] === "1" || m[1] === "first" ? 1 : 2; const y = yr(m[2]); return out(day(y, h === 1 ? 0 : 6, 1), h === 1 ? day(y, 5, 30) : day(y, 11, 31), `H${h} ${y}`); }
  // quarters anywhere in the text: "Q3 2025", "third quarter of 2025", "3Q25"
  m = s.match(/\bq([1-4])\s*(?:of\s*)?(?:fy\s*)?'?(\d{4}|\d{2})\b/) || s.match(/\b([1-4])q\s*'?(\d{2,4})\b/);
  if (m) { const q = +m[1], y = yr(m[2]); return out(day(y, (q - 1) * 3, 1), endOfMonth(y, q * 3 - 1), `Q${q} ${y}`); }
  m = s.match(/\b(first|second|third|fourth) quarter (?:of )?(\d{4})\b/);
  if (m) { const q = ["first", "second", "third", "fourth"].indexOf(m[1]) + 1, y = +m[2]; return out(day(y, (q - 1) * 3, 1), endOfMonth(y, q * 3 - 1), `Q${q} ${y}`); }
  // a written date: "December 1, 2026", "1 Dec 2026", "Dec 1st 2026"
  m = s.replace(/,/g, "").match(new RegExp(`\\b(${MON_RE}\\.? \\d{1,2}(?:st|nd|rd|th)? \\d{4}|\\d{1,2}(?:st|nd|rd|th)? ${MON_RE}\\.? \\d{4})\\b`, "i"));
  if (m) { const d = parseDate(m[1]); if (d) return out(d, d, ymd(d)); }
  // a month: "November 2026", "Nov. 2026", "2026-11"
  m = s.match(new RegExp(`\\b${MON_RE}\\.?\\s+(?:of\\s+)?(\\d{4})\\b`, "i"));
  if (m) { const y = +m[2], mi = monthIndex(m[1]); return out(day(y, mi, 1), endOfMonth(y, mi), `${MONTHS[mi][0].toUpperCase() + MONTHS[mi].slice(1)} ${y}`); }
  // a single full date
  m = s.match(/\b(\d{4}-\d{1,2}-\d{1,2})\b/);
  if (m) { const d = parseDate(m[1]); if (d) return out(d, d, ymd(d)); }
  // a year, fiscal or calendar: "2025", "FY2024", "fiscal 2024", "in 2023"
  m = s.match(/\b(?:fy|fiscal(?: year)?|cy|calendar(?: year)?)?\s*'?(\d{4})\b/);
  if (m && +m[1] > 1990 && +m[1] <= today.getUTCFullYear()) { const y = +m[1]; const fiscal = /\bfy|fiscal/.test(s); return out(day(y, 0, 1), day(y, 11, 31), fiscal ? `${y} (calendar year; fiscal years differ by company)` : `${y}`); }

  return out(back(12, "month"), today, `the last 12 months (could not read the period "${raw.slice(0, 60)}")`, true);
}
