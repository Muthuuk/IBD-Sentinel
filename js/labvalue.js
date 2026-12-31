/* labvalue.js - reads a laboratory result the way a laboratory prints it, or says why it cannot.
 *
 * Why this exists: numbers used to be read with parseFloat(), which turns "1,200" into 1 and ">2000" into nothing,
 * and by number-only boxes, which some browsers silently blank. Every typed or uploaded result now comes here first.
 *
 * The rule: a value is either understood, or refused with a reason. It is never guessed and never dropped in silence.
 *   "1,200" "1 200"      -> 1200           a comma or space followed by exactly three digits is a thousands separator
 *   ">2000" "<30"        -> kept with sign  results beyond the assay limits
 *   "1200 ug/g"          -> 1200 + unit
 *   "10,2"               -> refused         could be 10.2 or a slip, so the person is asked
 *   "-50" "12OO" "8-10"  -> refused
 */
(function (global) {
  "use strict";
  const THOUSANDS = /^\d{1,3}(?:[, \u00a0\u202f]\d{3})+(?:\.\d+)?$/;
  const PLAIN = /^\d+(?:\.\d+)?$/;
  const no = (typed, why) => ({ ok: false, typed, why });

  /** read("1,200 ug/g") -> { ok, value, sign: ""|"<"|">", unit, typed } or { ok: false, typed, why } */
  function read(input) {
    if (typeof input === "number") return isFinite(input) && input >= 0 ? { ok: true, value: input, sign: "", unit: "", typed: String(input) } : no(String(input), "a result cannot be negative");
    const typed = String(input == null ? "" : input).trim();
    if (!typed) return { ok: true, value: null, sign: "", unit: "", typed: "" };
    const s = typed.replace(/[\u2212\u2013]/g, "-").replace(/≥|>=/g, ">").replace(/≤|<=/g, "<").replace(/µ|μ/g, "u");
    if (/^[<>]?\s*-/.test(s)) return no(typed, "a result cannot be negative");
    const m = s.match(/^([<>])?\s*(\d[\d., \u00a0\u202f]*?)\s*([a-z%][a-z0-9%/^*.]*)?$/i);
    if (!m) return no(typed, "it is not a single number");
    let value;
    if (THOUSANDS.test(m[2])) value = parseFloat(m[2].replace(/[, \u00a0\u202f]/g, ""));
    else if (PLAIN.test(m[2])) value = parseFloat(m[2]);
    else return no(typed, "the comma or space is unclear; use a full stop for decimals, for example 10.2");
    return { ok: true, value, sign: m[1] || "", unit: (m[3] || "").toLowerCase(), typed };
  }

  /**
   * Check one result against what is possible for its box.
   * o.min, o.max: possible limits; o.hint: what to say outside them; o.unit: accepted unit text;
   * o.cuts: decision limits - "over 200" cannot be banded when a limit is 250, so it is refused rather than guessed.
   */
  function check(input, o) {
    o = o || {};
    const r = read(input);
    if (!r.ok || r.value == null) return r;
    if (r.unit && !(o.unit || []).includes(r.unit)) return no(r.typed, `the unit "${r.unit}" is not the one this box expects${o.unit && o.unit.length ? " (" + o.unit[0] + ")" : ""}`);
    if ((o.min != null && r.value < o.min) || (o.max != null && r.value > o.max)) return no(r.typed, o.hint || "it is outside the possible range for this box");
    if (o.cuts && r.sign === ">" && r.value < Math.max(...o.cuts)) return no(r.typed, `"over ${r.value}" could fall either side of a decision limit; ask the laboratory for the exact result`);
    if (o.cuts && r.sign === "<" && r.value > Math.min(...o.cuts)) return no(r.typed, `"under ${r.value}" could fall either side of a decision limit; ask the laboratory for the exact result`);
    return r;
  }

  /** Several results in one box. Separate them with a semicolon, or a comma and a space; "90, 95, 1,050" is three results. */
  function series(input, o) {
    const s = String(input == null ? "" : input).trim();
    if (!s) return [];
    const parts = /;|\n|,\s/.test(s) ? s.split(/;|\n|,\s+/) : s.split(/\s+/);
    return parts.map((p) => p.trim()).filter(Boolean).map((p) => check(p, o));
  }

  const api = { read, check, series };
  global.LabValue = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
