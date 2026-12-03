/* Unit tests for the IBD-Sentinel rules and models. Run: node tests/test_model.js */
const assert = require("assert");
const M = require("../js/model.js");

// York calprotectin pathway
assert.strictEqual(M.calprotectinPathway(60).band, "low");
assert.strictEqual(M.calprotectinPathway(150).band, "intermediate");
assert.strictEqual(M.calprotectinPathway(150, 300).band, "high");
assert.strictEqual(M.calprotectinPathway(150, 80).band, "low");
assert.strictEqual(M.calprotectinPathway(400).colour, "red");

// Triage: red flags override, model rises with calprotectin
assert.strictEqual(M.triage({ calprotectin: 30, redFlags: ["ida"] }).colour, "red");
const lo = M.triage({ calprotectin: 30 }).model.probability, hi = M.triage({ calprotectin: 420, diarrhoea: true, family: true }).model.probability;
assert.ok(hi > lo && hi > 0.85, [lo, hi]);
assert.strictEqual(M.triage({}).model, null);

// Activity scores
assert.strictEqual(M.hbi({ wellbeing: 1, pain: 1, stools: 2, mass: 0, complications: [] }).band, "Remission");
assert.strictEqual(M.hbi({ wellbeing: 2, pain: 2, stools: 4, mass: 0, complications: ["arth"] }).band, "Moderate");
assert.strictEqual(M.partialMayo({ freq: 3, bleed: 2, global: 3 }).score, 8);
assert.strictEqual(M.partialMayo({ freq: 0, bleed: 1, global: 0 }).band, "Remission");
assert.strictEqual(M.trueloveWitts({ bloodyStools: 8, hr: 104, crp: 45 }).severe, true);
assert.strictEqual(M.trueloveWitts({ bloodyStools: 8 }).severe, false);
assert.strictEqual(M.trueloveWitts({ bloodyStools: 3, hr: 110 }).severe, false);

// Flare forecast: higher score and calprotectin -> higher risk
const f1 = M.flareRisk({ diagnosis: "CD", score: 1, calprotectin: 30, age: 40 });
const f2 = M.flareRisk({ diagnosis: "CD", score: 7, calprotectin: 310, age: 38, biologic: true });
assert.ok(f2.probability > f1.probability, [f1.probability, f2.probability]);
assert.strictEqual(f1.level, "Low");
assert.strictEqual(f2.level, "High");

// Treatment planner: gut-joint rule and pre-biologic gate
const t = M.treatmentPlan({ diagnosis: "CD", severity: "moderate", steroidCourses: 2, flags: ["as"] });
assert.ok(t.cautions.some((c) => /IL-17/.test(c)));
assert.ok(t.cautions.some((c) => /steroid dependence/.test(c)));
assert.ok(!M.treatmentPlan({ diagnosis: "UC", severity: "mild", flags: [] }).steps.some((s) => /budesonide by mouth for up to 8 weeks/.test(s)));
assert.strictEqual(M.preBiologic(["tb", "hbv", "preg"]).ready, false);
assert.strictEqual(M.preBiologic(["tb", "hbv", "hcv", "hiv", "vzv", "stool"]).ready, true);

// Gut-joint link
assert.strictEqual(M.gutJoint({ direction: "AS", gut: ["diarrhoea4"], calprotectin: 310, il17: true }).colour, "red");
assert.strictEqual(M.gutJoint({ direction: "IBD", ibp: ["age40", "insidious", "exercise", "rest"] }).colour, "amber");
assert.strictEqual(M.gutJoint({ direction: "IBD", ibp: ["age40"] }).colour, "green");

// Stoma: 3 days over 1.5 L is high output; colostomy is not judged on volume
const s = M.stoma({ type: "ileostomy", outputs: [1.1, 1.6, 1.8, 2.1, 1.9], signs: ["dizzy", "thirst"] });
assert.strictEqual(s.high, true); assert.strictEqual(s.longestRun, 4); assert.strictEqual(s.colour, "red");
assert.strictEqual(M.stoma({ type: "ileostomy", outputs: [1.6, 1.0, 1.8, 1.7] }).high, false);
assert.strictEqual(M.stoma({ type: "colostomy", outputs: [1.6, 1.8, 1.9] }).high, false);
assert.strictEqual(M.stoma({ type: "ileostomy", outputs: [0.8], signs: ["colour"] }).colour, "red");
assert.strictEqual(M.stoma({ type: "ileostomy", outputs: [0.8, 0.9] }).colour, "green");

// Prevention: surveillance colonoscopy due after 8 years
assert.ok(M.prevention({ diagnosis: "UC", years: 9 }).items.some((i) => i.status === "red" && /surveillance colonoscopy is due/.test(i.text)));
assert.ok(!M.prevention({ diagnosis: "UC", years: 3 }).items.some((i) => /is due/.test(i.text)));

// Trends
assert.strictEqual(M.trend([310, 180, 90, 85, 190], { amber: 100, red: 250 }).colour, "amber");
assert.strictEqual(M.trend([40, 60, 300], { amber: 100, red: 250 }).colour, "red");
assert.strictEqual(M.trend([40, 35], { amber: 100, red: 250 }).colour, "green");

console.log("IBD-Sentinel: all model tests passed");
