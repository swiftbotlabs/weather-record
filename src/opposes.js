// The yes or no that opens a sentence: 1, -1, or 0 when it opens with neither.
export const side = (t) => (/^\W*(yes|confirmed|right|correct|true|accurate)\b/i.test(t) ? 1 : /^\W*(no|not|false|wrong|incorrect|inaccurate|invalid)\b/i.test(t) ? -1 : 0);
// When a model answers a described situation with the opposite of what the record alone says, the reply says so and gives both.
// The model's answer is kept, because the situation can change the verdict (a deadline, a tolerance, a plan).
export function flagOpposite(out) {
  const r = side(String(out.record_answer || "")), m = side(String(out.answer || ""));
  return r && m && r !== m ? { ...out, contradicts_record: true, confidence: Math.min(Number(out.confidence) || 0.5, 0.5), note: "The model's yes or no is the opposite of what the record alone says. The record's own sentence is in record_answer: check both." } : out;
}
