/* app.js - IBD-Sentinel screens: symptom triage, activity scores, flare forecast,
 * treatment planner, gut-joint link, stoma care, prevention plan, monitoring charts,
 * cohort data analytics, clinic letter, open data and ROI. */
(function () {
  "use strict";
  const { h, $, esc } = Core;
  const M = window.IBDModel;
  const C = window.Charts;
  const W = M.W;
  const state = { triage: null, score: null, tw: null, flare: null, plan: null, gj: null, stoma: null, prev: null, trend: null, moSource: null };

  const checkList = (items, cls) => h("div", {}, ...items.map((s) => h("label", { class: "check" }, h("input", { type: "checkbox", value: s.id, class: cls }), s.text)));
  const ticked = (cls) => [...document.querySelectorAll("." + cls + ":checked")].map((i) => i.value);
  const setTicks = (cls, ids) => document.querySelectorAll("." + cls).forEach((i) => (i.checked = ids.includes(i.value)));
  const field = (id, label, attrs) => h("div", {}, h("label", { for: id }, label), h("input", Object.assign({ type: "text", inputmode: "decimal", autocomplete: "off", id }, attrs || {})));
  const select = (id, label, opts) => h("div", {}, h("label", { for: id }, label), h("select", { id }, ...opts.map(([v, t]) => h("option", { value: v }, t))));
  const val = (id) => { const e = $("#" + id); return e ? e.value : ""; };

  /* Checking typed results. The boxes are plain text, not number-only boxes, because browsers disagree about "1,200"
   * in a number box: some read 1200, others blank it without a word. Every box is read by labvalue.js instead. */
  const FC = { max: 30000, unit: ["ug/g", "mcg/g", "mg/kg"], cuts: [100, 250] };
  const LIMITS = {
    t_fc: FC, t_rep: FC, f_fc: { max: 30000, unit: FC.unit }, g_fc: FC, mo_fc: FC,
    tw_st: { max: 60 }, h_stools: { max: 60 }, f_score: { max: 60 }, mo_sc: { max: 60 },
    tw_hr: { min: 20, max: 250, unit: ["bpm"], cuts: [90] },
    tw_t: { min: 30, max: 45, unit: ["c"], hint: "enter the temperature in \u00b0C, for example 37.0 (this may be \u00b0F)" },
    tw_hb: { min: 25, max: 250, unit: ["g/l"], cuts: [105], hint: "enter haemoglobin in g/L, for example 132 (this may be g/dL)" },
    tw_esr: { max: 200, cuts: [30] }, tw_crp: { max: 700, unit: ["mg/l"], cuts: [30] }, mo_crp: { max: 700, unit: ["mg/l"], cuts: [5, 30] },
    f_age: { max: 120 }, mo_age: { max: 120 }, p_ster: { max: 50 }, v_yrs: { max: 110 }, v_ster: { max: 12 },
    s_out: { max: 15, unit: ["l"], cuts: [1.5], hint: "enter each day in litres, for example 1.8 (this may be mL)" },
  };
  const nval = (id) => { const r = LabValue.check(val(id), LIMITS[id]); return r.ok && r.value != null ? r.value : ""; };
  const nseries = (id) => LabValue.series(val(id), LIMITS[id]).map((r) => r.value);
  /** True if every box can be read. If not, nothing is calculated: the person is told which entry, and why. */
  function readable(outSel, ids, lists) {
    const bad = [];
    const look = (id, r) => { if (!r.ok) bad.push([(document.querySelector(`label[for="${id}"]`) || {}).textContent || id, r]); };
    (ids || []).forEach((id) => look(id, LabValue.check(val(id), LIMITS[id])));
    (lists || []).forEach((id) => LabValue.series(val(id), LIMITS[id]).forEach((r) => look(id, r)));
    if (!bad.length) return true;
    $(outSel).innerHTML = `<div class="result amber" role="alert"><p><b>Please check what was typed. No advice has been given.</b></p><ul>${bad.map(([l, r]) => `<li>${esc(l)}: "${esc(r.typed)}" was not used because ${esc(r.why)}.</li>`).join("")}</ul></div>`;
    Core.trace("Check", `${bad.length} entry(ies) could not be read, so nothing was calculated.`, "alert");
    return false;
  }
  /** Show how each result was understood, so a misreading can be seen. */
  const readAs = (id, name, unit) => {
    const r = LabValue.check(val(id), LIMITS[id]);
    return r.ok && r.value != null ? `<p class="hint">${name} read as <b>${r.sign === ">" ? "over " : r.sign === "<" ? "under " : ""}${r.value} ${unit}</b>.</p>` : "";
  };
  const pct = (p) => Math.round(p * 100) + "%";
  const chartBox = (svg) => h("div", { class: "chartbox", html: svg });

  /* ---------- 1. Symptom triage ---------- */
  function renderTriage(p) {
    p.append(h("div", { class: "card" },
      h("h2", {}, "Bowel symptoms: could this be IBD?"),
      h("p", { class: "hint" }, "For adults with lower bowel symptoms (diarrhoea, pain, urgency). Faecal calprotectin is a stool test that rises when the bowel lining is inflamed. The agent follows the York calprotectin pathway and adds an explainable model fitted on the open IBDMDB study."),
      h("div", { class: "grid2" }, field("t_fc", "Faecal calprotectin (micrograms per gram)"), field("t_rep", "Repeat calprotectin, if done")),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "t_diar" }), "Diarrhoea in the past 2 weeks"),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "t_fam" }), "Parent, brother or sister with Crohn's or colitis"),
      h("h3", {}, "Red flags for bowel cancer (check first)"), checkList(M.RED_FLAGS, "rf"),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: runTriage }, "Assess")),
      h("div", { id: "triOut" })));
  }
  function runTriage() {
    if (!readable("#triOut", ["t_fc", "t_rep"])) return;
    const inp = { calprotectin: nval("t_fc"), repeat: nval("t_rep"), diarrhoea: $("#t_diar").checked, family: $("#t_fam").checked, redFlags: ticked("rf") };
    Core.trace("Perceive", `Calprotectin ${inp.calprotectin || "not given"}${inp.repeat ? ", repeat " + inp.repeat : ""}; ${inp.redFlags.length} red flag(s).`);
    const r = M.triage(inp); state.triage = Object.assign({ inp }, r);
    Core.trace("Plan", r.flags.length ? "Red flags found: cancer pathway checked before IBD." : "No red flags: apply the York calprotectin pathway.");
    let html = readAs("t_fc", "Calprotectin", "\u00b5g/g") + readAs("t_rep", "Repeat calprotectin", "\u00b5g/g") + `<p><b>Pathway:</b> ${esc(r.path.text)}</p>`;
    if (r.model) html += `<p><span class="pill ${r.model.probability >= 0.75 ? "red" : r.model.probability >= 0.5 ? "amber" : "green"}">Model</span> Estimated chance of IBD in a referred group like the study: <b>${pct(r.model.probability)}</b> <span class="hint">(cross-checked AUROC ${r.model.auroc.toFixed(2)} on 98 people)</span></p>`;
    html += `<p><b>Suggested action:</b> ${esc(r.action)}</p>`;
    const out = $("#triOut");
    out.innerHTML = `<div class="result ${r.colour}">${html}</div>`;
    if (r.model) out.append(Core.bars(r.model.contributions));
    Core.trace("Act", r.model ? `Triage model: ${pct(r.model.probability)} chance of IBD.` : "No calprotectin: model not run.");
    Core.trace("Check", r.flags.length ? "Cancer red flags override the IBD pathway." : r.path.band === "high" ? "Urgent referral threshold met." : "Pathway applied.", r.colour === "red" ? "alert" : "check");
    Core.addReport("Symptom triage", out.innerHTML);
  }

  /* ---------- 2. Activity scores ---------- */
  function renderScores(p) {
    const comp = [["arth", "Joint pain"], ["uveitis", "Eye inflammation (uveitis)"], ["en", "Erythema nodosum (tender red lumps on shins)"], ["aph", "Mouth ulcers"], ["pg", "Pyoderma gangrenosum (skin ulcer)"], ["fissure", "Anal fissure"], ["fistula", "New fistula"], ["abscess", "Abscess"]];
    p.append(h("div", { class: "card" },
      h("h2", {}, "Crohn's disease: Harvey-Bradshaw Index (HBI)"),
      h("p", { class: "hint" }, "A quick score of how active Crohn's disease is, based on the last 24 hours. Under 5 means remission; 5-7 mild; 8-16 moderate; over 16 severe."),
      h("div", { class: "grid2" },
        select("h_well", "General wellbeing", [["0", "0 Very well"], ["1", "1 Slightly below par"], ["2", "2 Poor"], ["3", "3 Very poor"], ["4", "4 Terrible"]]),
        select("h_pain", "Abdominal pain", [["0", "0 None"], ["1", "1 Mild"], ["2", "2 Moderate"], ["3", "3 Severe"]]),
        field("h_stools", "Liquid or very soft stools yesterday", { min: "0" }),
        select("h_mass", "Abdominal mass", [["0", "0 None"], ["1", "1 Dubious"], ["2", "2 Definite"], ["3", "3 Definite and tender"]])),
      h("h3", {}, "Complications (1 point each)"), checkList(comp.map(([id, text]) => ({ id, text })), "hc"),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: runHBI }, "Score Crohn's activity")), h("div", { id: "hbiOut" })),
    h("div", { class: "card" },
      h("h2", {}, "Ulcerative colitis: partial Mayo score and acute severe colitis check"),
      h("p", { class: "hint" }, "The partial Mayo score adds three items (0-3 each). Truelove and Witts criteria pick out acute severe colitis, which needs hospital care the same day."),
      h("div", { class: "grid2" },
        select("m_freq", "Stool frequency", [["0", "0 Normal for me"], ["1", "1 1-2 more than normal"], ["2", "2 3-4 more than normal"], ["3", "3 5 or more than normal"]]),
        select("m_bleed", "Rectal bleeding", [["0", "0 None"], ["1", "1 Streaks less than half the time"], ["2", "2 Obvious blood most of the time"], ["3", "3 Blood alone passed"]]),
        select("m_glob", "Clinician's overall view", [["0", "0 Normal"], ["1", "1 Mild"], ["2", "2 Moderate"], ["3", "3 Severe"]])),
      h("h3", {}, "Acute severe colitis check (Truelove and Witts)"),
      h("div", { class: "grid2" }, field("tw_st", "Bloody stools in 24 hours", { min: "0" }), field("tw_hr", "Pulse (beats per minute)"), field("tw_t", "Temperature (°C)"), field("tw_hb", "Haemoglobin (g/L)"), field("tw_esr", "ESR (mm/hr)"), field("tw_crp", "CRP (mg/L)")),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: runMayo }, "Score colitis activity")), h("div", { id: "mayoOut" })));
  }
  function runHBI() {
    if (!readable("#hbiOut", ["h_stools"])) return;
    const r = M.hbi({ wellbeing: val("h_well"), pain: val("h_pain"), stools: nval("h_stools"), mass: val("h_mass"), complications: ticked("hc") });
    state.score = { dx: "CD", name: "HBI", ...r };
    const html = `<p><span class="pill ${r.colour}">${r.band}</span> Harvey-Bradshaw Index <b>${r.score}</b></p>`;
    $("#hbiOut").innerHTML = `<div class="result ${r.colour}">${html}</div>`;
    Core.trace("Act", `HBI ${r.score} (${r.band}).`, r.colour === "red" ? "alert" : "check");
    Core.addReport("Crohn's activity (HBI)", html);
  }
  function runMayo() {
    if (!readable("#mayoOut", ["tw_st", "tw_hr", "tw_t", "tw_hb", "tw_esr", "tw_crp"])) return;
    const r = M.partialMayo({ freq: val("m_freq"), bleed: val("m_bleed"), global: val("m_glob") });
    const tw = M.trueloveWitts({ bloodyStools: nval("tw_st"), hr: nval("tw_hr"), temp: nval("tw_t"), hb: nval("tw_hb"), esr: nval("tw_esr"), crp: nval("tw_crp") });
    state.score = { dx: "UC", name: "partial Mayo", ...r }; state.tw = tw;
    const colour = tw.severe ? "red" : r.colour;
    const html = `<p><span class="pill ${r.colour}">${r.band}</span> Partial Mayo score <b>${r.score}</b> out of 9</p><p><b>Acute severe colitis check:</b> ${esc(tw.text)}</p>`;
    $("#mayoOut").innerHTML = `<div class="result ${colour}">${html}</div>`;
    Core.trace("Act", `Partial Mayo ${r.score} (${r.band}).`);
    Core.trace("Check", tw.severe ? "Truelove and Witts criteria met: emergency." : "Not acute severe colitis.", tw.severe ? "alert" : "check");
    Core.addReport("Colitis activity (partial Mayo + Truelove and Witts)", html);
  }

  /* ---------- 3. Flare forecast ---------- */
  function renderFlare(p) {
    p.append(h("div", { class: "card" },
      h("h2", {}, "Flare forecast: will the disease be active at the next check?"),
      h("p", { class: "hint" }, `For people already diagnosed with IBD. An explainable model fitted on ${W.flare.n_rows.toLocaleString("en-GB")} visits from ${W.flare.n_people} people in the open IBDMDB study predicts whether the disease will be active (score 5 or more) at the next review, about 2-8 weeks later. Tested on people it had not seen: AUROC ${W.flare.auroc_logistic.toFixed(2)}.`),
      h("div", { class: "grid2" },
        select("f_dx", "Diagnosis", [["CD", "Crohn's disease"], ["UC", "Ulcerative colitis"]]),
        field("f_score", "Current activity score (HBI for Crohn's, SCCAI for colitis)", { min: "0" }),
        field("f_fc", "Latest faecal calprotectin (leave blank if none)"),
        field("f_age", "Age (years)")),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "f_bio" }), "Needs a biologic medicine (e.g. infliximab, adalimumab, vedolizumab)"),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", id: "fRun", onclick: runFlare }, "Forecast"), h("button", { class: "btn3d light", type: "button", onclick: useScore }, "Use the score from Activity scores")),
      h("div", { id: "flOut" })));
  }
  function useScore() { if (state.score) { $("#f_dx").value = state.score.dx; $("#f_score").value = state.score.score; Core.trace("Plan", `Re-used the ${state.score.name} score of ${state.score.score}.`); } }
  function runFlare() {
    if (!readable("#flOut", ["f_score", "f_fc", "f_age"])) return;
    const inp = { diagnosis: val("f_dx"), score: nval("f_score"), calprotectin: nval("f_fc"), age: nval("f_age"), biologic: $("#f_bio").checked };
    Core.trace("Perceive", `${inp.diagnosis}, score ${inp.score || 0}, calprotectin ${inp.calprotectin || "unknown"}.`);
    const r = M.flareRisk(inp); state.flare = Object.assign({ inp }, r);
    const html = `<p><span class="pill ${r.colour}">${r.level}</span> Chance the disease is active at the next review: <b>${pct(r.probability)}</b> <span class="hint">(about 1 in 6 study visits were followed by active disease)</span></p><p><b>Suggested action:</b> ${esc(r.action)}</p>`;
    const out = $("#flOut");
    out.innerHTML = `<div class="result ${r.colour}">${html}</div>`;
    out.append(Core.bars(r.contributions));
    out.append(h("p", { class: "hint" }, "Red bars push the risk up and green bars pull it down. Measurements are compared with an average visit in the study; yes/no items show only when they apply. The biologic bar reflects that people who need biologics tend to have harder-to-control disease - it does not mean the medicine causes flares."));
    Core.trace("Act", `Flare model: ${pct(r.probability)} (${r.level}).`, r.level === "High" ? "alert" : "check");
    Core.addReport("Flare forecast", out.innerHTML);
  }

  /* ---------- 4. Treatment planner ---------- */
  function renderTreat(p) {
    const flags = [["as", "Also has ankylosing spondylitis / axial spondyloarthritis"], ["perianal", "Perianal fistula or abscess"], ["thiopurine", "Starting azathioprine or mercaptopurine"], ["older", "Aged 65 or over"], ["smoker", "Smokes"], ["pregnancy", "Pregnant or planning pregnancy"], ["infection", "Possible active infection"]];
    p.append(h("div", { class: "card" },
      h("h2", {}, "Treatment plan helper"),
      h("p", { class: "hint" }, "Sets out the usual treatment ladder from BSG and ECCO guidance, with safety cautions for this person. The IBD team chooses the actual medicine; this is a checklist to support the discussion."),
      h("div", { class: "grid2" },
        select("p_dx", "Diagnosis", [["UC", "Ulcerative colitis"], ["CD", "Crohn's disease"]]),
        select("p_sev", "Current flare", [["mild", "Mild"], ["moderate", "Moderate"], ["severe", "Severe"]]),
        field("p_ster", "Steroid courses in the past 12 months", { min: "0" })),
      h("h3", {}, "About this person"), checkList(flags.map(([id, text]) => ({ id, text })), "pf"),
      h("h3", {}, "Checks done before a biologic or JAK inhibitor"), checkList(M.PRE_BIOLOGIC, "pb"),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: runTreat }, "Build plan")), h("div", { id: "trOut" })));
  }
  function runTreat() {
    if (!readable("#trOut", ["p_ster"])) return;
    const inp = { diagnosis: val("p_dx"), severity: val("p_sev"), steroidCourses: nval("p_ster"), flags: ticked("pf") };
    const r = M.treatmentPlan(inp), g = M.preBiologic(ticked("pb"));
    state.plan = Object.assign({ inp, gate: g }, r);
    Core.trace("Perceive", `${inp.diagnosis}, ${inp.severity} flare, ${inp.flags.length} personal factor(s).`);
    let html = `<h3>Treatment ladder</h3><ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`;
    if (r.cautions.length) html += `<h3>Cautions for this person</h3><ul>${r.cautions.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`;
    html += g.ready ? `<p><span class="pill green">Ready</span> Essential pre-biologic checks are recorded.${g.missing.length ? " Still to do: " + g.missing.map((m) => esc(m.text)).join("; ") + "." : ""}</p>`
      : `<p><span class="pill red">Not ready for a biologic</span> Missing: ${g.critical.map((m) => esc(m.text)).join("; ")}.</p>`;
    const colour = inp.severity === "severe" ? "red" : r.cautions.length || !g.ready ? "amber" : "green";
    $("#trOut").innerHTML = `<div class="result ${colour}">${html}</div>`;
    Core.trace("Act", `${r.steps.length} treatment step(s), ${r.cautions.length} caution(s).`);
    Core.trace("Check", g.ready ? "Pre-biologic safety gate passed." : `${g.critical.length} essential check(s) missing - biologic start blocked.`, g.ready ? "check" : "alert");
    if (inp.flags.includes("as")) Core.trace("Explain", "Gut-joint rule applied: IL-17 inhibitors down-weighted, anti-TNF monoclonals and upadacitinib up-weighted.", "check");
    Core.addReport("Treatment plan", html);
  }

  /* ---------- 5. Gut-joint link ---------- */
  function renderGJ(p) {
    p.append(h("div", { class: "card" },
      h("h2", {}, "Gut-joint link: ankylosing spondylitis and IBD"),
      h("p", { class: "hint" }, "The same immune pathway (linked to the HLA-B27 gene) can inflame the spine, the bowel and the eye. About 5-10% of people with ankylosing spondylitis (AS) develop IBD, and many more have hidden gut inflammation. This tool checks the link in both directions."),
      select("g_dir", "Who is this person?", [["AS", "Has AS - checking the gut"], ["IBD", "Has IBD - checking the back"]]),
      h("div", { id: "gjFields" }), h("div", { id: "gjOut" })));
    $("#g_dir").onchange = gjFields; gjFields();
  }
  function gjFields() {
    const box = $("#gjFields"); box.innerHTML = "";
    if (val("g_dir") === "AS") box.append(h("h3", {}, "Gut symptoms"), checkList(M.GUT, "gg"), h("div", { class: "grid2" }, field("g_fc", "Faecal calprotectin, if done")),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "g_il17" }), "Taking an IL-17 inhibitor (secukinumab, ixekizumab, bimekizumab)"),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "g_nsaid" }), "Taking anti-inflammatory painkillers (NSAIDs) regularly"));
    else box.append(h("h3", {}, "Back pain features (ASAS inflammatory back pain)"), checkList(M.IBP, "gi"),
      h("label", { class: "check" }, h("input", { type: "checkbox", id: "g_uv" }), "Has had a red, painful eye (uveitis)"));
    box.append(h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: runGJ }, "Check the link")));
  }
  function runGJ() {
    const dir = val("g_dir");
    if (dir === "AS" && !readable("#gjOut", ["g_fc"])) return;
    const inp = dir === "AS" ? { direction: "AS", gut: ticked("gg"), calprotectin: nval("g_fc"), il17: $("#g_il17").checked, nsaid: $("#g_nsaid").checked } : { direction: "IBD", ibp: ticked("gi"), uveitis: $("#g_uv").checked };
    const r = M.gutJoint(inp); state.gj = Object.assign({ inp }, r);
    const html = `<ul>${r.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p class="hint">For long-term spine monitoring, see the companion SpA-Sentinel app (https://spa-sentinel.onrender.com).</p>`;
    $("#gjOut").innerHTML = `<div class="result ${r.colour}">${html}</div>`;
    Core.trace("Act", `Gut-joint check (${dir} direction): ${r.lines.length} finding(s).`, r.colour === "red" ? "alert" : "check");
    Core.addReport("Gut-joint link", html);
  }

  /* ---------- 6. Stoma care ---------- */
  function renderStoma(p) {
    p.append(h("div", { class: "card" },
      h("h2", {}, "Stoma care check"),
      h("p", { class: "hint" }, "Many people with IBD live with a stoma (a bowel opening on the tummy, with a bag). An ileostomy (from the small bowel) can lose a lot of fluid and salt; over 1.5 litres a day for 3 days is a 'high-output stoma'. No open stoma dataset exists yet, so this tool uses published guidance rules rather than a trained model."),
      h("div", { class: "grid2" }, select("s_type", "Type of stoma", [["ileostomy", "Ileostomy (small bowel)"], ["jejunostomy", "Jejunostomy (high small bowel)"], ["colostomy", "Colostomy (large bowel)"]]),
        h("div", {}, h("label", { for: "s_out" }, "Daily output for recent days, in litres, oldest first (e.g. 1.2, 1.8, 2.0)"), h("input", { type: "text", id: "s_out" }))),
      h("h3", {}, "How is the person?"), checkList(M.STOMA_SIGNS, "ss"),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: runStoma }, "Check")), h("div", { id: "stOut" })));
  }
  function runStoma() {
    if (!readable("#stOut", [], ["s_out"])) return;
    const inp = { type: val("s_type"), outputs: nseries("s_out"), signs: ticked("ss") };
    const r = M.stoma(inp); state.stoma = Object.assign({ inp }, r);
    Core.trace("Perceive", `${inp.type}; ${r.outputs.length} day(s) of output; ${inp.signs.length} sign(s).`);
    const html = `<ul>${r.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`;
    const out = $("#stOut");
    out.innerHTML = `<div class="result ${r.colour}">${html}</div>`;
    if (r.outputs.length) out.append(chartBox(C.lines("Daily stoma output (litres)", r.outputs.map((_, i) => "Day " + (i + 1)), { Output: r.outputs }, [{ value: 1.5, label: "1.5 L high-output line", colour: "#C0392B" }], "Litres")));
    Core.trace("Check", r.urgent ? "Urgent stoma warning sign." : r.high ? "High-output stoma rule met." : "Stoma rules checked.", r.colour === "red" ? "alert" : "check");
    Core.addReport("Stoma care", out.innerHTML);
  }

  /* ---------- 7. Prevention plan ---------- */
  function renderPrev(p) {
    const opts = [["smoker", "Smokes"], ["nsaid", "Uses NSAID painkillers regularly"], ["immuno", "On immune-suppressing treatment"], ["jak", "On or starting a JAK inhibitor"], ["thiopurine", "On azathioprine or mercaptopurine"], ["colonicCD", "Crohn's affecting the colon (large bowel)"], ["psc", "Primary sclerosing cholangitis (liver)"], ["female", "Female"], ["family", "Relatives worried about their own risk"], ["fluDone", "Flu vaccine done this season"], ["pneumoDone", "Pneumococcal vaccine done"], ["shinglesDone", "Shingles vaccine done"]];
    p.append(h("div", { class: "card" },
      h("h2", {}, "Prevention and health-maintenance plan"),
      h("p", { class: "hint" }, "Prevents flares and complications: smoking, painkillers, vaccines, bones, blood tests, bowel-cancer surveillance, skin, mood. Items in red or amber are due."),
      h("div", { class: "grid2" }, select("v_dx", "Diagnosis", [["UC", "Ulcerative colitis"], ["CD", "Crohn's disease"]]), field("v_yrs", "Years since symptoms began", { min: "0" }), field("v_ster", "Months on steroids in the past year", { min: "0" })),
      checkList(opts.map(([id, text]) => ({ id, text })), "pv"),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: runPrev }, "Make plan")), h("div", { id: "pvOut" })));
  }
  function runPrev() {
    if (!readable("#pvOut", ["v_yrs", "v_ster"])) return;
    const t = ticked("pv"), inp = { diagnosis: val("v_dx"), years: nval("v_yrs"), steroidMonths: nval("v_ster") || 0 };
    t.forEach((k) => (inp[k] = true));
    const r = M.prevention(inp); state.prev = r;
    const html = `<p><b>${r.due}</b> item(s) need action.</p><ul class="plan">${r.items.map((i) => `<li><span class="pill ${i.status}">${i.status === "green" ? "OK" : i.status === "red" ? "Now" : "Due"}</span> ${esc(i.text)}</li>`).join("")}</ul>`;
    $("#pvOut").innerHTML = `<div class="result ${r.items.some((i) => i.status === "red") ? "red" : "amber"}">${html}</div>`;
    Core.trace("Act", `Prevention plan: ${r.due} item(s) due.`, "check");
    Core.addReport("Prevention plan", html);
  }

  /* ---------- 8. Monitoring charts ---------- */
  // Test people for this screen: real, anonymised participants from the open IBDMDB study (data/ibdmdb_visits.csv),
  // loaded on first use, plus one made-up worked example (David).
  let cohort = null;
  async function loadCohort() {
    if (cohort) return cohort;
    const txt = await (await fetch("data/ibdmdb_visits.csv")).text();
    const [head, ...rows] = txt.trim().split(/\r?\n/);
    const cols = head.split(",");
    const people = {};
    rows.forEach((line) => {
      const r = {}; line.split(",").forEach((v, i) => (r[cols[i]] = v));
      (people[r.pid] = people[r.pid] || []).push(r);
    });
    cohort = Object.entries(people)
      .map(([pid, visits]) => ({ pid, visits: visits.filter((v) => v.calprot_known === "1" && v.calprotectin !== "") }))
      .filter((p) => p.visits.length >= 3 && ["CD", "UC"].includes(p.visits[0].diagnosis));
    return cohort;
  }
  const DX = { CD: "Crohn's", UC: "colitis" };
  async function fillPeople() {
    const sel = $("#mo_person"); if (!sel || sel.options.length > 1) return;
    try {
      (await loadCohort()).forEach((p) => {
        const v = p.visits[0];
        sel.append(h("option", { value: p.pid }, `${p.pid} - ${DX[v.diagnosis]}, age ${Math.round(+v.age)}, ${v.male === "1" ? "male" : "female"}, ${p.visits.length} visits`));
      });
    } catch (e) { sel.append(h("option", { value: "" }, "Could not load the study data")); }
  }
  function loadPerson() {
    const p = (cohort || []).find((x) => x.pid === val("mo_person")); if (!p) return;
    const v = p.visits.slice(-8); // the last 8 visits keep the chart readable
    $("#mo_fc").value = v.map((r) => Math.round(+r.calprotectin)).join(", ");
    $("#mo_sc").value = v.map((r) => (r.score === "" ? "" : Math.round(+r.score))).filter((x) => x !== "").join(", ");
    $("#mo_crp").value = "";
    const last = v[v.length - 1];
    $("#mo_dx").value = last.diagnosis; $("#mo_age").value = Math.round(+last.age); $("#mo_bio").checked = last.biologic === "1" || last.biologic === "1.0";
    state.moSource = `IBDMDB participant ${p.pid} (real, anonymised research data; the study did not record CRP)`;
    runMonitor();
  }
  function loadDavid() {
    $("#mo_fc").value = "310, 180, 90, 85, 190"; $("#mo_sc").value = "7, 5, 3, 2, 4"; $("#mo_crp").value = "24, 12, 4, 3, 6";
    $("#mo_dx").value = "CD"; $("#mo_age").value = 38; $("#mo_bio").checked = true;
    state.moSource = "David (made-up worked example)";
    runMonitor();
  }
  function renderMonitor(p) {
    p.append(h("div", { class: "card" },
      h("h2", {}, "Monitoring charts for one person"),
      h("p", { class: "hint" }, "Type results from successive visits, oldest first, with a comma and a space between them (for example 90, 95, 1,050), or load a test person below. Two things then happen: safety rules check the trend against the action lines and spot doubling or steady rises, and the AI flare model estimates the chance the disease is active at the next review."),
      h("h3", {}, "Load a test person"),
      h("div", { class: "grid2" },
        h("div", {}, h("label", { for: "mo_person" }, "Real, anonymised person from the open IBDMDB study"), h("select", { id: "mo_person" }, h("option", { value: "" }, "Choose a person..."))),
        h("div", { class: "row" }, h("button", { class: "btn3d light", type: "button", onclick: loadPerson }, "Load this person"),
          h("button", { class: "btn3d light", type: "button", onclick: loadDavid }, "Load example: David"))),
      h("h3", {}, "Results over time"),
      h("div", { class: "grid2" },
        h("div", {}, h("label", { for: "mo_fc" }, "Faecal calprotectin results"), h("input", { type: "text", id: "mo_fc" })),
        h("div", {}, h("label", { for: "mo_sc" }, "Activity scores (HBI or SCCAI)"), h("input", { type: "text", id: "mo_sc" })),
        h("div", {}, h("label", { for: "mo_crp" }, "CRP results (mg/L)"), h("input", { type: "text", id: "mo_crp" }))),
      h("h3", {}, "About the person (used by the AI forecast)"),
      h("div", { class: "grid2" },
        select("mo_dx", "Diagnosis", [["CD", "Crohn's disease"], ["UC", "Ulcerative colitis"]]),
        field("mo_age", "Age (years)", { min: "0" }),
        h("label", { class: "check" }, h("input", { type: "checkbox", id: "mo_bio" }), "On a biologic")),
      h("div", { class: "row" }, h("button", { class: "btn3d", type: "button", onclick: () => { state.moSource = null; runMonitor(); } }, "Draw charts and forecast")), h("div", { id: "moOut" })));
    fillPeople();
  }
  function runMonitor() {
    if (!readable("#moOut", ["mo_age"], ["mo_fc", "mo_sc", "mo_crp"])) return;
    const fc = nseries("mo_fc"), sc = nseries("mo_sc"), crp = nseries("mo_crp");
    const out = $("#moOut"); out.innerHTML = "";
    const parts = [];
    if (fc.length) { const t = M.trend(fc, { amber: 100, red: 250 }); parts.push(["Calprotectin", t]); out.append(chartBox(C.lines("Faecal calprotectin", fc.map((_, i) => "Visit " + (i + 1)), { Calprotectin: fc }, [{ value: 100, label: "100 watch", colour: "#B9770E" }, { value: 250, label: "250 act", colour: "#C0392B" }], "micrograms/g"))); }
    if (sc.length) { const t = M.trend(sc, { amber: 5, red: 8 }); parts.push(["Activity score", t]); out.append(chartBox(C.lines("Activity score", sc.map((_, i) => "Visit " + (i + 1)), { Score: sc }, [{ value: 5, label: "5 active", colour: "#B9770E" }], "points"))); }
    if (crp.length) { const t = M.trend(crp, { amber: 5, red: 30 }); parts.push(["CRP", t]); out.append(chartBox(C.lines("CRP", crp.map((_, i) => "Visit " + (i + 1)), { CRP: crp }, [{ value: 5, label: "5 upper normal", colour: "#B9770E" }, { value: 30, label: "30", colour: "#C0392B" }], "mg/L"))); }
    if (!parts.length) { out.innerHTML = `<div class="result amber">Enter at least one series of results, or load a test person.</div>`; return; }
    const worst = parts.some(([, t]) => t.colour === "red") ? "red" : parts.some(([, t]) => t.colour === "amber") ? "amber" : "green";
    const src = state.moSource ? `<p class="hint">Data: ${esc(state.moSource)}.</p>` : "";
    const how = LabValue.series(val("mo_fc"), LIMITS.mo_fc).map((r) => (r.sign === ">" ? "over " : r.sign === "<" ? "under " : "") + r.value).join("; ");
    const html = `<h3>Safety rules: trend check</h3>${src}${how ? `<p class="hint">Calprotectin read as <b>${esc(how)}</b>.</p>` : ""}<ul>${parts.map(([n, t]) => `<li><b>${n}:</b> ${esc(t.text)}</li>`).join("")}</ul>`;
    // AI forecast: the flare model fitted on the IBDMDB visits, applied to the latest results
    const inp = { diagnosis: val("mo_dx"), score: sc.length ? sc[sc.length - 1] : 0, calprotectin: fc.length ? fc[fc.length - 1] : "", age: nval("mo_age"), biologic: $("#mo_bio").checked };
    const r = M.flareRisk(inp);
    const ai = h("div", { class: "result " + r.colour, html: `<h3>AI forecast: flare model</h3><p><span class="pill ${r.colour}">${r.level}</span> Chance the disease is active at the next review: <b>${pct(r.probability)}</b>, from the latest results (calprotectin ${inp.calprotectin === "" ? "not given" : inp.calprotectin}, score ${inp.score}).</p><p><b>Suggested action:</b> ${esc(r.action)}</p><p class="hint">The model learned from ${W.flare.n_rows.toLocaleString("en-GB")} visits by ${W.flare.n_people} people in the open IBDMDB study and scored ${W.flare.auroc_logistic.toFixed(2)} (AUROC) on people it had never seen. The bars show what pushed this estimate up (red) or down (green). The rules above always take priority.</p>` });
    ai.append(Core.bars(r.contributions));
    out.prepend(ai);
    out.prepend(h("div", { class: "result " + worst, html }));
    state.trend = parts; state.flare = Object.assign({ inp }, r);
    Core.trace("Act", `Trend check on ${parts.length} series; flare model ${pct(r.probability)} (${r.level}).`, worst === "red" || r.level === "High" ? "alert" : "check");
    Core.addReport("Monitoring trends and flare forecast", out.innerHTML);
  }

  /* ---------- 9. Data analytics ---------- */
  function renderAnalytics(p) {
    const co = W.cohort, tr = W.triage, fl = W.flare;
    const card = h("div", { class: "card" },
      h("h2", {}, "Data analytics: what the open IBDMDB data shows"),
      h("p", { class: "hint" }, `${co.people["Crohn's disease"]} people with Crohn's disease, ${co.people["Ulcerative colitis"]} with ulcerative colitis and ${co.people["No IBD"]} people with bowel symptoms but no IBD, followed for about a year (${co.visits.toLocaleString("en-GB")} scored visits). Source: Lloyd-Price et al., Nature 2019 (ibdmdb.org).`));
    card.append(h("div", { class: "charts" },
      chartBox(C.bars("Number of people in each first calprotectin band", co.calprotectin_bands.labels, co.calprotectin_bands.groups, "People")),
      chartBox(C.lines("% of visits with active disease (score 5+), by 8-week block", co.active_by_8_weeks.labels, co.active_by_8_weeks.groups, null, "% active")),
      chartBox(C.roc("Triage model: IBD vs no IBD (cross-validated)", tr.roc, tr.auroc_logistic)),
      chartBox(C.roc("Flare model: active at next visit (tested on unseen people)", fl.roc, fl.auroc_logistic)),
      chartBox(C.calibration("Flare model calibration: predicted vs observed", fl.calibration)),
      chartBox(C.bars("People ever on each medicine group", Object.keys(co.people_ever_on), { People: Object.values(co.people_ever_on) }, "People"))));
    const yr = tr.york_rule_100, pr = fl.persistence_rule;
    card.append(h("h3", {}, "Model choice and comparison"), h("table", { class: "data", html:
      `<tr><th>Task</th><th>Simple rule</th><th>Explainable model (used)</th><th>Boosted trees (black box)</th></tr>
       <tr><td>IBD triage (${tr.n_people} people)</td><td>Calprotectin 100 or more: finds ${pct(yr.sensitivity)} of IBD, ${pct(yr.specificity)} of non-IBD correctly cleared</td><td>AUROC ${tr.auroc_logistic.toFixed(2)}</td><td>AUROC ${tr.auroc_boosted_trees.toFixed(2)}</td></tr>
       <tr><td>Flare at next visit (${fl.n_rows} visits, ${fl.n_people} people)</td><td>"Next visit = this visit": finds ${pct(pr.sensitivity)} of flares</td><td>AUROC ${fl.auroc_logistic.toFixed(2)}, Brier ${fl.brier_logistic.toFixed(3)}</td><td>AUROC ${fl.auroc_boosted_trees.toFixed(2)}</td></tr>` }),
      h("p", { class: "hint" }, "The black-box model is no better than the explainable one on this data, so the app uses the explainable model: every prediction can be shown as bars. The cohort is small and from US centres, so weights must be re-fitted on local NHS data before any clinical use."));
    p.append(card);
    Core.trace("Act", "Cohort analytics drawn from the open IBDMDB data.", "check");
    Core.addReport("Data analytics", card.innerHTML);
  }

  /* ---------- 10. Clinic letter ---------- */
  function renderLetter(p) {
    const s = state, parts = [];
    if (s.triage) parts.push(`Symptom triage: calprotectin ${s.triage.inp.calprotectin || "not done"}${s.triage.model ? `; model chance of IBD ${pct(s.triage.model.probability)}` : ""}. ${s.triage.action}`);
    if (s.score) parts.push(`Activity: ${s.score.name} ${s.score.score} (${s.score.band}).`);
    if (s.tw && s.tw.severe) parts.push(`URGENT: ${s.tw.text}`);
    if (s.flare) parts.push(`Flare forecast: ${pct(s.flare.probability)} chance of active disease at next review (${s.flare.level}). ${s.flare.action}`);
    if (s.plan) parts.push(`Treatment plan discussed: ${s.plan.steps[0]}${s.plan.cautions.length ? " Cautions: " + s.plan.cautions.join(" ") : ""} Pre-biologic checks: ${s.plan.gate.ready ? "complete" : "missing " + s.plan.gate.critical.map((m) => m.text).join(", ")}.`);
    if (s.gj) parts.push(`Gut-joint link: ${s.gj.lines.join(" ")}`);
    if (s.stoma) parts.push(`Stoma: ${s.stoma.lines.join(" ")}`);
    if (s.prev) parts.push(`Prevention: ${s.prev.due} item(s) due - ${s.prev.items.filter((i) => i.status !== "green").map((i) => i.text.split(":")[0]).join("; ")}.`);
    if (s.trend) parts.push(`Monitoring: ${s.trend.map(([n, t]) => n + " - " + t.text).join(" ")}`);
    const text = parts.length ? `Dear Gastroenterology / IBD team,\n\nRe: [Patient name, date of birth, NHS number]\n\nI would be grateful for your review of this patient.\n\n${parts.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nThis summary was prepared with the IBD-Sentinel decision-support prototype and checked by me.\n\nYours sincerely,\n[Clinician name]` : "Run one or more tools first; the letter is built from their results.";
    p.append(h("div", { class: "card" }, h("h2", {}, "Clinic or referral letter draft"),
      h("p", { class: "hint" }, "A structured letter helps the IBD team triage quickly. Check and edit before sending."),
      h("textarea", { id: "letter", style: "min-height:300px" }, text),
      h("div", { class: "row" }, h("button", { class: "btn3d alt", type: "button", onclick: () => { navigator.clipboard && navigator.clipboard.writeText($("#letter").value); Core.trace("Act", "Letter copied to the clipboard.", "check"); } }, "Copy letter"))));
    Core.trace("Act", `Letter drafted from ${parts.length} result(s).`);
    if (parts.length) Core.addReport("Letter", `<pre style="white-space:pre-wrap">${esc(text)}</pre>`);
  }

  /* ---------- 11. Open data ---------- */
  function renderData(p) {
    p.append(h("div", { class: "card" }, h("h2", {}, "Open datasets behind IBD-Sentinel"),
      h("p", { class: "hint" }, "Prediction needs data. These open datasets are used now or planned for the next version. The Colab notebook re-trains the models and shows how to train an image model on LIMUC."),
      h("table", { class: "data", html: `<tr><th>Dataset</th><th>What it contains</th><th>How IBD-Sentinel uses it</th></tr>` +
        M.DATASETS.map((d) => `<tr><td><a href="${d.url}" target="_blank" rel="noopener">${esc(d.name)}</a><br><span class="hint">${esc(d.cite)}</span></td><td>${esc(d.what)}</td><td>${esc(d.use)}</td></tr>`).join("") }),
      h("div", { class: "row" }, h("a", { class: "btn3d gold", href: "https://colab.research.google.com/github/Muthuuk/IBD-Sentinel/blob/main/notebooks/IBD_Sentinel_Colab.ipynb", target: "_blank", rel: "noopener" }, "Open the Colab notebook"))));
    Core.trace("Perceive", "Listed the open datasets and their role.");
  }

  /* ---------- 12. ROI ---------- */
  function renderROI(p) {
    Core.roi(p, {
      intro: "Example: an NHS IBD service with about 2,500 patients, GP calprotectin triage and a stoma care team.",
      fields: [
        { id: "setup", label: "Set-up cost (build, safety case, integration) £", value: 120000 },
        { id: "running", label: "Running cost per year £", value: 45000 },
        { id: "scopes", label: "Colonoscopies avoided per year (better triage)", value: 150 },
        { id: "scopeCost", label: "Cost per colonoscopy £", value: 600 },
        { id: "admits", label: "Flare admissions avoided per year (earlier review)", value: 15 },
        { id: "admitCost", label: "Cost per IBD admission £", value: 4500 },
        { id: "stomaAdm", label: "High-output stoma readmissions avoided per year", value: 10 },
        { id: "stomaCost", label: "Cost per readmission £", value: 3500 },
        { id: "reviews", label: "Clinic reviews supported per year", value: 4000 },
        { id: "mins", label: "Minutes saved per review", value: 4 },
        { id: "rate", label: "Clinician cost per minute £", value: 1.2 },
      ],
      compute: (v) => Core.roiModel(v.setup, v.running, v.scopes * v.scopeCost + v.admits * v.admitCost + v.stomaAdm * v.stomaCost + v.reviews * v.mins * v.rate),
      note: "Year 1 assumes 60% adoption. Check avoided colonoscopies and admissions against local audit data.",
    });
  }

  /* ---------- guided tour ---------- */
  const tour = [
    { module: "triage", title: "Meet Sarah (example patient)", text: "Sarah, 24, has had diarrhoea for six weeks. Her calprotectin is 420 and her mother has Crohn's disease. No cancer red flags. The York pathway says urgent referral, and the model estimates a high chance of IBD - the bars show calprotectin and diarrhoea driving it.",
      action: () => { $("#t_fc").value = 420; $("#t_rep").value = ""; $("#t_diar").checked = true; $("#t_fam").checked = true; setTicks("rf", []); runTriage(); } },
    { module: "scores", title: "Sarah is diagnosed with colitis - and flares", text: "Months later Sarah has 8 bloody stools a day, a pulse of 104 and CRP 45. The partial Mayo score is 8, and the agent raises a red alert: acute severe colitis, same-day hospital care.",
      action: () => { $("#m_freq").value = "3"; $("#m_bleed").value = "2"; $("#m_glob").value = "3"; $("#tw_st").value = 8; $("#tw_hr").value = 104; $("#tw_t").value = 37.5; $("#tw_crp").value = 45; runMayo(); } },
    { module: "gutjoint", title: "David: ankylosing spondylitis with new gut symptoms", text: "David, 38, has AS and takes secukinumab (an IL-17 inhibitor). He now has 5 weeks of diarrhoea and tummy pain, with calprotectin 310. The agent flags the gut-joint link: urgent gastroenterology referral and a rheumatology review of the IL-17 medicine.",
      action: () => { $("#g_dir").value = "AS"; gjFields(); setTicks("gg", ["diarrhoea4", "pain"]); $("#g_fc").value = 310; $("#g_il17").checked = true; runGJ(); } },
    { module: "treat", title: "Planning David's treatment", text: "David is found to have Crohn's disease. With AS ticked, the planner prefers adalimumab, infliximab or upadacitinib and warns against IL-17 inhibitors. The safety gate stays red until TB, hepatitis, HIV, chickenpox and stool tests are recorded.",
      action: () => { $("#p_dx").value = "CD"; $("#p_sev").value = "moderate"; $("#p_ster").value = 2; setTicks("pf", ["as"]); setTicks("pb", ["tb", "hbv", "preg", "vacc"]); runTreat(); } },
    { module: "flare", title: "Forecasting David's next flare", text: "On treatment, David's HBI is 7 and calprotectin 310. The flare model, fitted on the open IBDMDB data, estimates his chance of active disease at the next review and explains why.",
      action: () => { $("#f_dx").value = "CD"; $("#f_score").value = 7; $("#f_fc").value = 310; $("#f_age").value = 38; $("#f_bio").checked = true; runFlare(); } },
    { module: "monitor", title: "Watching the trend", text: "David's calprotectin over five visits: 310, 180, 90, 85, 190. The chart shows it settling and then doubling - an early warning before symptoms return.",
      action: () => loadDavid() },
    { module: "stoma", title: "Margaret: a new ileostomy", text: "Margaret, 67, had her colon removed for colitis. Her ileostomy output has been 1.6, 1.8, 2.1 and 1.9 litres a day, and she feels dizzy and thirsty. The agent detects a high-output stoma with dehydration and gives the standard fluid advice while she contacts the team.",
      action: () => { $("#s_type").value = "ileostomy"; $("#s_out").value = "1.1, 1.6, 1.8, 2.1, 1.9"; setTicks("ss", ["dizzy", "thirst"]); runStoma(); } },
    { module: "prevent", title: "Prevention plan", text: "Sarah's plan, 9 years after her symptoms began, on azathioprine: vaccines, no live vaccines, yearly bloods, sun protection, cervical screening - and her bowel-cancer surveillance colonoscopy is now due.",
      action: () => { $("#v_dx").value = "UC"; $("#v_yrs").value = 9; $("#v_ster").value = 0; setTicks("pv", ["immuno", "thiopurine", "female", "fluDone"]); runPrev(); } },
    { module: "analytics", title: "Graphic analytics from open data", text: "These charts come from the open IBDMDB study: calprotectin by diagnosis, how often disease is active over a year, and how well each model performs (ROC curves and calibration)." },
    { module: "letter", title: "Clinic letter", text: "Every result from the tour is pulled into one structured letter for the clinician to check, edit and send." },
    { module: "blood", title: "My blood test results", text: "Upload a PDF or photo of a blood test report, or type the numbers. Everything stays on this device. In this made-up example CRP is raised and iron, vitamin B12, vitamin D, potassium and magnesium are low, as can happen in a Crohn's flare or with a high-output stoma.",
      action: () => { if (bloodUI) bloodUI.example(); } },
    { module: "roi", title: "Return on investment", text: "Press 'Calculate ROI' to see costs, savings and payback for an example NHS IBD service.", action: () => $("#roiRun").click() },
  ];


  /* ---------- My blood test results (shared reader in js/bloodtests.js; everything stays in the browser) ---------- */
  let bloodUI = null;
  function renderBlood(p) {
    const card = h("div", { class: "card" });
    const root = document.createElement("div");
    root.style.setProperty("--bt-accent", "#B03A2E");
    card.append(root);
    p.append(card);
    bloodUI = window.BloodTests.mount(root, { app: "ibd-sentinel", onTrace: (step, text, kind) => Core.trace(step, text, kind) });
  }

  Core.init({
    modules: [
      { id: "triage", icon: "🔎", label: "Symptom triage", desc: "Calprotectin + model", render: renderTriage },
      { id: "scores", icon: "📏", label: "Activity scores", desc: "HBI, Mayo, severe colitis", render: renderScores, color: "#1B6F7A" },
      { id: "flare", icon: "📈", label: "Flare forecast", desc: "Predictive model", render: renderFlare, color: "#6C5B9E" },
      { id: "treat", icon: "💊", label: "Treatment plan", desc: "Ladder + safety gate", render: renderTreat, color: "#1E8449" },
      { id: "gutjoint", icon: "🦴", label: "Gut-joint link", desc: "AS ⇄ IBD", render: renderGJ, color: "#B9770E" },
      { id: "stoma", icon: "🛟", label: "Stoma care", desc: "High output, red flags", render: renderStoma, color: "#AF601A" },
      { id: "prevent", icon: "🛡️", label: "Prevention plan", desc: "Vaccines, bones, surveillance", render: renderPrev, color: "#117A65" },
      { id: "monitor", icon: "📉", label: "Monitoring charts", desc: "Trends over visits", render: renderMonitor, color: "#2874A6" },
      { id: "analytics", icon: "📊", label: "Data analytics", desc: "Open IBDMDB cohort", render: renderAnalytics, color: "#7D3C98" },
      { id: "letter", icon: "✉️", label: "Clinic letter", desc: "Structured summary", render: renderLetter, color: "#34495E" },
      { id: "data", icon: "📚", label: "Open data", desc: "Datasets and Colab", render: renderData, color: "#5D6D7E" },
      { id: "blood", icon: "🩸", label: "My blood test results", desc: "Upload or type, explained simply", render: renderBlood, color: "#B03A2E" },
      { id: "roi", icon: "💷", label: "ROI calculator", desc: "Costs and savings", render: renderROI, color: "#E76F51" },
    ],
    tour,
  });
  window.IBDSentinelApp = { state, runTriage, runMayo, runHBI, runFlare, runTreat, runGJ, runStoma, runPrev, runMonitor };
})();
