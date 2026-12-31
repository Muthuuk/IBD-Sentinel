/* model.js - IBD-Sentinel rules and explainable models.
 *
 * Pure functions (no screen code) so they can be tested in Node: node tests/test_model.js
 *
 * Sources for the rules (summarised in plain English; full references are in the paper):
 *  - York Faecal Calprotectin Care Pathway (Turvill et al.; supports NICE DG11): under 100 ug/g
 *    IBD unlikely, 100-250 repeat in 2-4 weeks, over 250 urgent referral / straight-to-test.
 *  - NICE NG12: when bowel cancer is suspected, use FIT and the suspected-cancer pathway;
 *    calprotectin is not a cancer test.
 *  - Harvey-Bradshaw Index (Crohn's), partial Mayo score (ulcerative colitis) and
 *    Truelove and Witts criteria for acute severe colitis.
 *  - BSG 2019 (Lamb et al.) and ECCO guidance for the treatment ladder and pre-biologic checks.
 *  - ASAS criteria for inflammatory back pain (gut-joint link with ankylosing spondylitis).
 *  - High-output stoma guidance (BAPEN/BIFA; Nightingale 2022): over 1.5 L a day for 3 days.
 * The two prediction models are fitted on the open IBDMDB/HMP2 cohort (model/train_model.py,
 * weights in js/weights.js). They are research models from a small cohort and must be
 * re-fitted and validated locally before any clinical use. Local protocols always take priority.
 */
(function (global) {
  "use strict";

  const W = global.IBD_WEIGHTS || (typeof require !== "undefined" ? require("./weights.js") : null);
  const LV = global.LabValue || (typeof require !== "undefined" ? require("./labvalue.js") : null);
  // A value the reader cannot understand is null here; the screens (and calprotectinPathway) say so before this point.
  const num = (v) => { const r = LV.read(v); return r.ok ? r.value : null; };
  const sigmoid = (z) => 1 / (1 + Math.exp(-z));
  const log2 = (v) => Math.log(Math.max(5, v)) / Math.LN2;

  /* ---------------- shared explainable logistic model ---------------- */
  function logistic(task, x) {
    const m = W[task];
    let z = m.intercept;
    const contributions = [];
    m.features.forEach((f) => {
      const v = x[f.id] == null ? f.mean : x[f.id];
      z += f.w * v;
      // yes/no items count only when present; measurements are compared with the study average
      const binary = f.mean > 0 && f.mean < 1 && (v === 0 || v === 1);
      const value = binary ? f.w * v : f.w * (v - f.mean);
      if (Math.abs(value) > 0.005) contributions.push({ label: f.label, value });
    });
    return { probability: sigmoid(z), contributions, auroc: m.auroc_logistic };
  }

  /* ---------------- 1. symptom triage ---------------- */
  const RED_FLAGS = [
    { id: "rb50", text: "Aged 50 or over with unexplained rectal bleeding" },
    { id: "ida", text: "Iron-deficiency anaemia without an obvious cause" },
    { id: "wl", text: "Unexplained weight loss" },
    { id: "mass", text: "A lump (mass) felt in the abdomen or back passage" },
    { id: "chg60", text: "Aged 60 or over with a change in bowel habit" },
  ];

  /** York faecal calprotectin care pathway. fc and repeat in micrograms per gram. */
  function calprotectinPathway(fc, repeat) {
    for (const x of [repeat, fc]) {
      const r = LV.check(x, { max: 30000, unit: ["ug/g", "mcg/g", "mg/kg"], cuts: [100, 250] });
      if (!r.ok) return { band: "invalid", colour: "amber", text: `The calprotectin result "${r.typed}" was not used: ${r.why}. No advice is given until it is corrected.` };
    }
    fc = num(fc); repeat = num(repeat);
    if (fc == null) return { band: "none", colour: "", text: "No calprotectin result entered. Ask for a faecal calprotectin test if the person is under 60 with lower bowel symptoms and no red flags." };
    const v = repeat != null ? repeat : fc;
    const which = repeat != null ? "repeat" : "first";
    if (v > 250) return { band: "high", colour: "red", text: `The ${which} result is over 250: urgent gastroenterology referral (straight-to-test colonoscopy where available).` };
    if (v >= 100) return repeat != null
      ? { band: "intermediate", colour: "amber", text: "The repeat result is still 100-250: routine gastroenterology referral." }
      : { band: "intermediate", colour: "amber", text: "100-250 is a grey zone: repeat the test in 2-4 weeks, avoiding anti-inflammatory painkillers (NSAIDs) and aspirin if possible." };
    return { band: "low", colour: "green", text: `The ${which} result is under 100: IBD is unlikely. Manage as irritable bowel syndrome if that fits, and review if symptoms persist (refer routinely if still unwell and 50 or over, or calprotectin was 50 or more).` };
  }

  function triage(inp) {
    const flags = (inp.redFlags || []).map((id) => RED_FLAGS.find((r) => r.id === id)).filter(Boolean);
    const path = calprotectinPathway(inp.calprotectin, inp.repeat);
    const fc = path.band === "invalid" ? null : num(inp.calprotectin);
    const model = fc == null ? null : logistic("triage", {
      log2_calprotectin: log2(num(inp.repeat) != null ? num(inp.repeat) : fc),
      diarrhoea_2wk: inp.diarrhoea ? 1 : 0, family_history: inp.family ? 1 : 0,
    });
    let colour = path.colour || "amber", action = path.text;
    if (flags.length) { colour = "red"; action = "Red flags present: follow the suspected bowel cancer pathway (FIT test and urgent referral under NICE NG12) first. A normal calprotectin does NOT rule out cancer."; }
    return { flags, path, model, colour, action };
  }

  /* ---------------- 2. activity scores ---------------- */
  /** Harvey-Bradshaw Index for Crohn's disease. */
  function hbi(inp) {
    const s = (num(inp.wellbeing) || 0) + (num(inp.pain) || 0) + (num(inp.stools) || 0) + (num(inp.mass) || 0) + (inp.complications || []).length;
    const band = s < 5 ? "Remission" : s <= 7 ? "Mild" : s <= 16 ? "Moderate" : "Severe";
    return { score: s, band, colour: s < 5 ? "green" : s <= 7 ? "amber" : "red" };
  }
  /** Partial Mayo score for ulcerative colitis (stool frequency, rectal bleeding, global assessment; each 0-3). */
  function partialMayo(inp) {
    const parts = [num(inp.freq) || 0, num(inp.bleed) || 0, num(inp.global) || 0];
    const s = parts[0] + parts[1] + parts[2];
    const band = s <= 1 ? "Remission" : s <= 4 ? "Mild" : s <= 6 ? "Moderate" : "Severe";
    return { score: s, band, colour: s <= 1 ? "green" : s <= 4 ? "amber" : "red" };
  }
  /** Truelove and Witts: 6+ bloody stools a day plus at least one sign of being systemically unwell. */
  function trueloveWitts(inp) {
    const stools = num(inp.bloodyStools) || 0;
    const signs = [];
    if (num(inp.hr) != null && num(inp.hr) > 90) signs.push("pulse over 90");
    if (num(inp.temp) != null && num(inp.temp) > 37.8) signs.push("temperature over 37.8°C");
    if (num(inp.hb) != null && num(inp.hb) < 105) signs.push("haemoglobin under 105 g/L");
    if (num(inp.esr) != null && num(inp.esr) > 30) signs.push("ESR over 30");
    if (num(inp.crp) != null && num(inp.crp) > 30) signs.push("CRP over 30");
    const severe = stools >= 6 && signs.length >= 1;
    return { severe, signs, stools,
      text: severe ? `Acute severe colitis (${stools} bloody stools a day with ${signs.join(", ")}): same-day hospital assessment. This is a medical emergency.`
        : stools >= 6 ? "Six or more bloody stools a day but no systemic signs recorded yet: check pulse, temperature, haemoglobin and CRP today."
          : "Does not meet the Truelove and Witts criteria for acute severe colitis." };
  }

  /* ---------------- 3. flare forecast ---------------- */
  function flareRisk(inp) {
    const fc = num(inp.calprotectin);
    const r = logistic("flare", {
      score_now: num(inp.score) || 0,
      log2_calprotectin: fc == null ? log2(50) : log2(fc),
      calprot_unknown: fc == null ? 1 : 0,
      biologic: inp.biologic ? 1 : 0,
      crohns: inp.diagnosis === "CD" ? 1 : 0,
      child: num(inp.age) != null && num(inp.age) < 18 ? 1 : 0,
    });
    r.level = r.probability >= 0.4 ? "High" : r.probability >= 0.2 ? "Moderate" : "Low";
    r.colour = r.level === "High" ? "red" : r.level === "Moderate" ? "amber" : "green";
    r.action = r.level === "High" ? "Arrange an early review (within 2 weeks), check calprotectin, bloods and stool infection screen, and agree a flare plan."
      : r.level === "Moderate" ? "Bring the next review forward and repeat calprotectin; make sure the person knows how to reach the IBD advice line."
        : "Continue the usual follow-up plan.";
    return r;
  }

  /* ---------------- 4. treatment planner ---------------- */
  const PRE_BIOLOGIC = [
    { id: "tb", text: "Tuberculosis test (IGRA blood test, with chest X-ray if needed)", critical: true },
    { id: "hbv", text: "Hepatitis B (surface antigen and core antibody)", critical: true },
    { id: "hcv", text: "Hepatitis C antibody", critical: true },
    { id: "hiv", text: "HIV test", critical: true },
    { id: "vzv", text: "Chickenpox (varicella) immunity", critical: true },
    { id: "preg", text: "Pregnancy test or plans discussed (if relevant)", critical: false },
    { id: "vacc", text: "Vaccines up to date (live vaccines given at least 4 weeks before starting)", critical: false },
    { id: "stool", text: "Stool tests to rule out infection (including C. difficile)", critical: true },
  ];

  function treatmentPlan(inp) {
    const dx = inp.diagnosis, sev = inp.severity, f = inp.flags || [];
    const has = (k) => f.includes(k);
    const steps = [], cautions = [];
    if (sev === "severe") steps.push("Severe flare: same-day hospital assessment for intravenous steroids, blood tests, stool infection screen and a surgical opinion (rescue therapy if no response by day 3).");
    if (dx === "UC") {
      if (sev === "mild" || sev === "moderate") steps.push("First line: mesalazine (5-ASA) by mouth, plus a mesalazine enema or suppository if the rectum or left colon is involved.");
      if (sev === "moderate") steps.push("If no better in 2-4 weeks, or symptoms are troublesome: a course of oral prednisolone (or budesonide MMX for milder disease), tapering over about 8 weeks.");
      steps.push("If steroids are needed twice or more in a year, or the disease returns as steroids are reduced: step up to a thiopurine or an advanced therapy (anti-TNF, vedolizumab, ustekinumab, an IL-23 medicine, a JAK inhibitor or ozanimod/etrasimod) chosen with the IBD team.");
    } else {
      if (sev === "mild") steps.push("Mild ileocaecal Crohn's: budesonide by mouth for up to 8 weeks. Mesalazine is not recommended for Crohn's disease.");
      if (sev === "moderate") steps.push("Moderate Crohn's: oral prednisolone to settle the flare, with early discussion of a steroid-sparing treatment.");
      steps.push("High-risk features (young age at diagnosis, perianal disease, extensive small-bowel disease, steroid need) favour early advanced therapy: anti-TNF (infliximab or adalimumab), ustekinumab, risankizumab, vedolizumab or upadacitinib, chosen with the IBD team.");
      if (has("perianal")) steps.push("Perianal fistula or abscess: pelvic MRI and a surgical examination first; drain any abscess before starting anti-TNF (infliximab is the usual first choice).");
    }
    if (has("as")) {
      steps.push("Gut-joint link: this person also has ankylosing spondylitis / axial spondyloarthritis. Prefer a medicine that treats both: infliximab or adalimumab, or upadacitinib (licensed for both).");
      cautions.push("Avoid IL-17 inhibitors (secukinumab, ixekizumab) - they can start or worsen IBD. Etanercept treats the spine but not the bowel.");
      cautions.push("Keep anti-inflammatory painkillers (NSAIDs) to the lowest dose and shortest time - they can trigger IBD flares. Agree a joint plan with rheumatology.");
    }
    if ((num(inp.steroidCourses) || 0) >= 2) cautions.push(`${num(inp.steroidCourses)} steroid courses in the past year: this is steroid dependence - escalate treatment rather than give more steroids. Protect bones (calcium and vitamin D; bone scan if steroids for 3 months or more).`);
    if (has("thiopurine")) cautions.push("Before azathioprine or mercaptopurine: check the TPMT enzyme level, then monitor blood counts and liver tests. Advise sun protection (skin cancer risk).");
    if (has("older")) cautions.push("Aged 65 or over: JAK inhibitors carry extra warnings (blood clots, heart problems, cancer) - use only if no suitable alternative. Watch infection risk with combined immunosuppression.");
    if (has("smoker")) cautions.push(dx === "CD" ? "Smoking makes Crohn's disease worse and raises the chance of surgery: stopping smoking is one of the most effective treatments. Also a JAK inhibitor caution." : "Smoking is a caution for JAK inhibitors. Offer stop-smoking support.");
    if (has("pregnancy")) cautions.push("Pregnancy or planning pregnancy: methotrexate and ozanimod/JAK inhibitors must be avoided; most other treatments can continue - specialist advice before any change.");
    if (has("infection")) cautions.push("Active infection: treat the infection first and rule out C. difficile before escalating immune-suppressing treatment.");
    return { steps, cautions };
  }

  function preBiologic(done) {
    const missing = PRE_BIOLOGIC.filter((c) => !done.includes(c.id));
    const critical = missing.filter((c) => c.critical);
    return { ready: critical.length === 0, missing, critical };
  }

  /* ---------------- 5. gut-joint link (ankylosing spondylitis <-> IBD) ---------------- */
  const IBP = [
    { id: "age40", text: "Back pain started before age 40" },
    { id: "insidious", text: "It came on gradually" },
    { id: "exercise", text: "It gets better with exercise" },
    { id: "rest", text: "It does not get better with rest" },
    { id: "night", text: "Pain at night that improves on getting up" },
  ];
  const GUT = [
    { id: "diarrhoea4", text: "Diarrhoea for 4 weeks or more" },
    { id: "blood", text: "Blood in the stool" },
    { id: "pain", text: "Ongoing tummy (abdominal) pain" },
    { id: "weight", text: "Unexplained weight loss" },
    { id: "anaemia", text: "Anaemia (low haemoglobin or iron)" },
    { id: "perianal", text: "Painful lumps or discharge around the back passage" },
  ];
  function gutJoint(inp) {
    const res = { colour: "green", lines: [] };
    if (inp.direction === "AS") {
      const g = (inp.gut || []).length, fc = num(inp.calprotectin);
      if (g === 0 && fc == null) res.lines.push("No gut symptoms recorded. Ask about bowel symptoms at each review: about 5-10% of people with AS develop IBD.");
      if (g > 0) { res.colour = "amber"; res.lines.push(`${g} gut symptom(s): request a faecal calprotectin test.`); }
      if (fc != null && fc >= 100) { res.colour = fc > 250 ? "red" : "amber"; res.lines.push(fc > 250 ? "Calprotectin over 250 in someone with AS: refer urgently to gastroenterology." : "Calprotectin 100-250: repeat in 2-4 weeks and discuss with gastroenterology."); }
      if (inp.il17) { res.colour = "red"; res.lines.push("On an IL-17 inhibitor with gut symptoms: tell the rheumatology team now - this medicine can trigger IBD and may need switching (for example to adalimumab or infliximab)."); }
      if (inp.nsaid && g > 0) res.lines.push("Taking NSAIDs: these can cause or worsen bowel inflammation and can raise calprotectin. Review the need for them.");
    } else {
      const n = (inp.ibp || []).length;
      res.lines.push(`${n} of 5 inflammatory back pain features (ASAS).`);
      if (n >= 4) { res.colour = "amber"; res.lines.push("Four or more features: this suggests inflammatory back pain. Refer to rheumatology for assessment for axial spondyloarthritis (HLA-B27 test and MRI of the sacroiliac joints may help)."); }
      if (inp.uveitis) { res.colour = "amber"; res.lines.push("Eye inflammation (uveitis) is another sign of the gut-joint-eye link: same-day eye assessment if the eye is red and painful."); }
      if (n < 4 && !inp.uveitis) res.lines.push("Fewer than four features: mechanical back pain is more likely. Review if the pattern changes.");
    }
    return res;
  }

  /* ---------------- 6. stoma care ---------------- */
  const STOMA_SIGNS = [
    { id: "dizzy", text: "Dizzy or light-headed, especially on standing", dehydration: true },
    { id: "thirst", text: "Very thirsty or dry mouth", dehydration: true },
    { id: "urine", text: "Passing little urine, or dark urine", dehydration: true },
    { id: "cramps", text: "Muscle cramps or tiredness", dehydration: true },
    { id: "noOutput", text: "No output for 6 hours or more (ileostomy) with tummy pain or swelling", urgent: true },
    { id: "vomit", text: "Vomiting and unable to keep fluids down", urgent: true },
    { id: "colour", text: "Stoma looks dark red, purple or black", urgent: true },
    { id: "bleedIn", text: "Bleeding from inside the stoma", urgent: true },
    { id: "skin", text: "Sore, broken or weeping skin around the stoma" },
    { id: "bulge", text: "A bulge around the stoma (possible hernia)" },
    { id: "leak", text: "Bag leaking more than once a day" },
  ];
  function stoma(inp) {
    const outputs = (inp.outputs || []).map(num).filter((v) => v != null);
    const signs = (inp.signs || []).map((id) => STOMA_SIGNS.find((s) => s.id === id)).filter(Boolean);
    const limit = 1.5;
    let run = 0, best = 0;
    outputs.forEach((v) => { run = v > limit ? run + 1 : 0; best = Math.max(best, run); });
    const high = inp.type !== "colostomy" && best >= 3;
    const dehydr = signs.filter((s) => s.dehydration).length;
    const urgent = signs.filter((s) => s.urgent);
    const lines = [];
    let colour = "green";
    if (urgent.length) { colour = "red"; lines.push("Urgent: " + urgent.map((s) => s.text.toLowerCase()).join("; ") + ". Contact the surgical team or go to A&E now (possible blockage or blood-supply problem)."); }
    if (high) {
      colour = colour === "red" ? "red" : "amber";
      lines.push(`High-output stoma: over ${limit} litres a day for ${best} days in a row. Contact the stoma nurse or IBD team today.`);
      lines.push("Usual advice while waiting: limit ordinary drinks (water, tea, coffee, juice, fizzy drinks) to about 0.5-1 litre a day and sip an oral rehydration solution (about 1 litre a day, e.g. St Mark's solution or double-strength Dioralyte as directed). Take loperamide only if it has been prescribed for you.");
    }
    if (dehydr >= 2) { colour = "red"; lines.push(`${dehydr} signs of dehydration: needs a same-day check of kidney function and salts (sodium, potassium, magnesium).`); }
    else if (dehydr === 1) { if (colour === "green") colour = "amber"; lines.push("One sign of dehydration: increase oral rehydration solution and recheck in a few hours."); }
    signs.filter((s) => !s.urgent && !s.dehydration).forEach((s) => { if (colour === "green") colour = "amber"; lines.push(`${s.text}: book a stoma nurse review (bag fit, skin care, hernia support belt).`); });
    if (!lines.length) lines.push(outputs.length ? "Output and symptoms look settled. Keep recording daily output." : "Enter daily output and any symptoms.");
    return { colour, high, longestRun: best, dehydrationSigns: dehydr, urgent: urgent.length, lines, outputs };
  }

  /* ---------------- 7. prevention and health maintenance ---------------- */
  function prevention(inp) {
    const p = inp, items = [];
    const add = (status, text) => items.push({ status, text });
    if (p.smoker) add("red", p.diagnosis === "CD" ? "Stop smoking: the single most helpful step in Crohn's disease (fewer flares and operations). Offer referral to the stop-smoking service." : "Stop smoking for general health and before any JAK inhibitor.");
    if (p.nsaid) add("amber", "Avoid regular anti-inflammatory painkillers (ibuprofen, naproxen) where possible - they can trigger flares. Paracetamol is usually safer.");
    add(p.fluDone ? "green" : "amber", "Yearly flu vaccine" + (p.immuno ? " (inactivated injection - not the nasal spray)." : "."));
    add(p.pneumoDone ? "green" : "amber", "Pneumococcal vaccine (one-off, plus boosters as advised if immunosuppressed).");
    add("amber", "COVID-19 boosters as offered under the current UK programme for immunosuppressed people.");
    if (p.immuno || p.jak) add(p.shinglesDone ? "green" : "amber", "Shingles vaccine (Shingrix, the non-live vaccine) as offered under the current UK programme, ideally before starting a JAK inhibitor.");
    if (p.immuno) add("amber", "No live vaccines (e.g. yellow fever, oral typhoid) while on immune-suppressing treatment - check with the IBD team before travel.");
    if (p.steroidMonths >= 3) add("amber", "Steroids for 3 months or more: calcium and vitamin D, and consider a bone density (DEXA) scan.");
    add("amber", "Blood tests at least yearly: full blood count, iron, ferritin, vitamin B12, folate, vitamin D, kidney and liver tests.");
    if (p.diagnosis === "UC" || p.colonicCD) {
      const yrs = num(p.years) || 0;
      if (p.psc) add("red", "Primary sclerosing cholangitis: yearly bowel-cancer surveillance colonoscopy from diagnosis.");
      else add(yrs >= 8 ? "red" : "green", yrs >= 8 ? `${yrs} years since symptoms began: a bowel-cancer surveillance colonoscopy is due (BSG advises one about 8 years after onset, then every 1-5 years by risk).` : `Surveillance colonoscopy will be due about 8 years after symptoms began (in about ${Math.max(0, Math.ceil(8 - yrs))} year(s)).`);
    }
    if (p.thiopurine) add("amber", "On azathioprine or mercaptopurine: daily sun protection and a yearly skin check.");
    if (p.female) add("amber", "Keep cervical screening up to date (immunosuppression raises the risk of HPV-related changes).");
    add("amber", "Ask about mood, sleep, fatigue and bowel control - common in IBD and treatable. Offer psychological support if needed.");
    add("green", "Keep active and eat a varied diet; see an IBD dietitian before cutting out food groups. No single diet is proven to prevent flares.");
    if (p.family) add("green", "Relatives: IBD cannot yet be prevented, but not smoking and early testing (calprotectin) for persistent bowel symptoms help.");
    const due = items.filter((i) => i.status !== "green").length;
    return { items, due };
  }

  /* ---------------- 8. monitoring trends ---------------- */
  function trend(values, limits) {
    const v = values.map(num).filter((x) => x != null);
    if (v.length < 2) return { text: "Enter at least two results to see a trend.", colour: "" };
    const last = v[v.length - 1], prev = v[v.length - 2];
    const rising = v.length >= 3 && v[v.length - 1] > v[v.length - 2] && v[v.length - 2] > v[v.length - 3];
    if (last > limits.red) return { text: `Latest value ${last} is above ${limits.red}: arrange review.`, colour: "red", rising };
    if (last >= limits.amber && last >= prev * 2) return { text: `Latest value has doubled (${prev} to ${last}): an early sign of a flare - repeat and review.`, colour: "amber", rising };
    if (rising && last >= limits.amber) return { text: "Three rising results in a row: bring the review forward.", colour: "amber", rising };
    if (last >= limits.amber) return { text: `Latest value ${last} is in the watch zone.`, colour: "amber", rising };
    return { text: "Values are in the expected range.", colour: "green", rising };
  }

  /* ---------------- open datasets (shown in the app and the paper) ---------------- */
  const DATASETS = [
    { name: "IBDMDB / HMP2 (Integrative Human Microbiome Project)", use: "Used: trains the IBD triage and flare models (131 people, 1,420 scored visits).", what: "Crohn's, colitis and symptomatic non-IBD controls followed for a year: calprotectin, HBI/SCCAI, medicines, multi-omics.", url: "https://ibdmdb.org", cite: "Lloyd-Price et al., Nature 2019" },
    { name: "LIMUC - Labeled Images for Ulcerative Colitis", use: "Used in the Colab notebook: trains an image model that grades colonoscopy pictures (Mayo 0-3).", what: "11,276 colonoscopy images from 564 people, graded by expert gastroenterologists. CC BY 4.0.", url: "https://zenodo.org/records/5827695", cite: "Polat et al., Inflamm Bowel Dis 2023" },
    { name: "HyperKvasir", use: "Optional: extra endoscopy images, including colitis graded by severity.", what: "Over 110,000 gastrointestinal images and videos, about 10,600 labelled.", url: "https://datasets.simula.no/hyper-kvasir/", cite: "Borgli et al., Scientific Data 2020" },
    { name: "GEO GSE16879 (infliximab response)", use: "Planned: predicting who responds to infliximab from bowel biopsies.", what: "Mucosal gene expression before and after first infliximab in UC and Crohn's.", url: "https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=GSE16879", cite: "Arijs et al., Gut 2009" },
    { name: "MIMIC-IV (PhysioNet, credentialed access)", use: "Planned: hospital admissions with IBD and high-output stoma (dehydration, readmission).", what: "De-identified hospital records; free after training and a data use agreement.", url: "https://physionet.org/content/mimiciv/", cite: "Johnson et al., Scientific Data 2023" },
  ];

  const api = { RED_FLAGS, PRE_BIOLOGIC, IBP, GUT, STOMA_SIGNS, DATASETS, W,
    logistic, calprotectinPathway, triage, hbi, partialMayo, trueloveWitts, flareRisk,
    treatmentPlan, preBiologic, gutJoint, stoma, prevention, trend };
  global.IBDModel = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
