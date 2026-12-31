/* Input-format tests: every entry is understood or refused, never guessed or dropped. Run: node tests/test_input_formats.js */
const assert = require("assert");
const L = require("../js/labvalue.js"), M = require("../js/model.js"), BT = require("../js/bloodtests.js");
const v = (s) => { const r = L.check(s, { unit: ["ug/g"] }); return r.ok ? r.sign + r.value : "refused"; };

// 1. How a single value is read
[["1200", "1200"], ["1,200", "1200"], ["1 200", "1200"], ["12,500.5", "12500.5"], [">2000", ">2000"], [">2,000", ">2000"], ["<30", "<30"], ["≥200", ">200"],
 ["1200 ug/g", "1200"], ["1200 µg/g", "1200"], ["-50", "refused"], ["−50", "refused"], ["10,2", "refused"], ["1,20", "refused"], ["12OO", "refused"], ["8-10", "refused"], ["1.200.5", "refused"]]
  .forEach(([a, b]) => assert.strictEqual(v(a), b, a));
assert.strictEqual(L.read("").value, null, "an empty box is empty, not an error");

// 2. Lists: a comma and a space separate results; a comma inside a number does not
assert.deepStrictEqual(L.series("90, 95, 1,050").map((r) => r.value), [90, 95, 1050]);
assert.deepStrictEqual(L.series("1,800 2,000 2,200").map((r) => r.value), [1800, 2000, 2200]);
assert.deepStrictEqual(L.series("310; >2000").map((r) => r.sign + r.value), ["310", ">2000"]);
assert.ok(L.series("1,8 2,0 2,2").every((r) => !r.ok));

// 3. Limits beyond the assay range that straddle a decision limit are refused
const FC = { cuts: [100, 250] };
assert.ok(L.check(">2000", FC).ok && L.check("<30", FC).ok);
assert.ok(!L.check(">200", FC).ok && !L.check("<150", FC).ok);

// 4. The rules themselves, called directly
assert.strictEqual(M.calprotectinPathway("1,200").band, "high");
assert.strictEqual(M.calprotectinPathway(">2000").band, "high");
assert.strictEqual(M.calprotectinPathway("<30").band, "low");
assert.strictEqual(M.calprotectinPathway("-50").band, "invalid");
assert.strictEqual(M.calprotectinPathway("").band, "none");

// 5. The report reader
const F = (s, id) => { const r = BT.parse(s, "ibd-sentinel")[id || "ferritin"]; return r.bad ? "refused" : r.sign + r.value; };
assert.strictEqual(F("Ferritin 1,200 ug/L (30-300)"), "1200");
assert.strictEqual(F("Ferritin 1 200 ug/L (30-300)"), "1200");
assert.strictEqual(F("Ferritin >2,000 ug/L"), ">2000");
assert.strictEqual(F("Ferritin -50 ug/L"), "refused");
assert.strictEqual(F("Platelets 412 150-400", "plt"), "412", "a result followed by its range is not a thousands space");
assert.deepStrictEqual(BT.parse("Platelets 412 150-400", "ibd-sentinel").plt.labRange, [150, 400]);
assert.strictEqual(F("Potassium 4,2 mmol/L", "k"), "4.2", "a decimal comma still works");
assert.strictEqual(F("Platelets 1,050 x10^9/L (150-400)", "plt"), "1050");

// 6. Cell counts printed per microlitre are refused, never read as x10^9/L; Indian grouping is not a decimal
assert.strictEqual(F("WBC 7,500 /cumm", "wbc"), "refused");
assert.strictEqual(F("Platelets 2,50,000 /cumm", "plt"), "refused");
assert.strictEqual(F("Platelets 250,000", "plt"), "refused");
assert.strictEqual(F("WBC 7.5 x10^9/L", "wbc"), "7.5");
console.log("Input formats: all tests passed");
