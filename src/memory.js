// The model reasons over the facts in the question. With fewer than two figures given there is nothing to work a new figure out from, so one that stands
// neither in the question nor in the record or the service's own rules comes from the model's memory and is not passed on. Names such as ERC-20 or HTTP 200 are no figures.
const numbersIn = (s) => (String(s).replace(/[\u2010-\u2015]/g, "-").replace(/\b(?:HTTP|TCP|UDP|port|article|section|step|RFC)\s*\d+|\b[A-Za-z]{2,}-?\d+\b/gi, " ").match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => Number(x.replace(/,/g, "")));
export function fromMemory(a, question, ...rules) {
  const given = numbersIn(question.replace(/\b(?:19|20)\d\d-\d\d(?:-\d\d)?\b|\b(?:19|20)\d\d\b/g, " ")); if (given.length > 1) return null;
  const known = new Set([...(String(question).match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => Number(x.replace(/,/g, ""))), ...rules.flatMap((x) => numbersIn(x)), 0, 1, 2, 3, 100]), odd = numbersIn(a).find((n) => !known.has(n)); return odd === undefined ? null : `${odd} stands neither in the question nor in the record`;
}
