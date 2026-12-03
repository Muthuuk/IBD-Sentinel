"""
train_model.py - fits and checks the two IBD-Sentinel prediction models on the
open IBDMDB / HMP2 data, then writes the results the web app uses.

The two models (in plain English):
  1. IBD triage model - for a person with bowel symptoms, how likely is it that
     they have inflammatory bowel disease (Crohn's or colitis) rather than a
     non-inflammatory problem such as irritable bowel syndrome?
  2. Flare model - for a person who already has IBD, how likely is it that the
     disease will be active at the next check-up (about 2-8 weeks later)?

Both are logistic regression models: each input has one weight, so every
prediction can be shown as a set of bars (what pushed the risk up or down).
For comparison the script also fits a gradient-boosted tree model (a more
flexible "black box") and a simple rule, so the paper can report whether the
extra complexity buys anything.

Checking: people, not visits, are split between training and testing
(grouped cross-validation), so the model is always tested on people it has
never seen. We report AUROC (how well it ranks people: 0.5 = coin toss,
1.0 = perfect), Brier score (how close the probabilities are; lower is better)
and a calibration table.

Outputs:
  model/output/results.json  full numbers for the paper
  js/weights.js              model weights + cohort charts for the web app

Run:   python model/train_model.py
The data files are made by model/build_dataset.py (already included in data/).
This is a small research cohort (131 people). The weights must be re-fitted and
validated on local data, with clinical safety sign-off, before any real use.
"""
import argparse
import json
import os

import numpy as np

try:
    import pandas as pd
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import brier_score_loss, roc_auc_score, roc_curve
    from sklearn.model_selection import GroupKFold, StratifiedKFold
except ImportError as exc:  # pragma: no cover
    raise SystemExit("Please run: pip install -r requirements.txt") from exc

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
SEED = 2027

# ---------- feature definitions (id, plain-English label) ----------
# Kept deliberately short. Age and sex were tried in the triage model but the study's
# controls were mostly young people referred for symptoms, which gave misleading
# weights; most medicines were dropped from the flare model because sicker people
# are given stronger medicines, so their weights would read as "the medicine causes
# flares" (confounding by indication). The biologic flag is kept with an honest label.
TRIAGE_FEATURES = [
    ("log2_calprotectin", "Faecal calprotectin (each doubling)"),
    ("diarrhoea_2wk", "Diarrhoea in the past 2 weeks"),
    ("family_history", "Parent or sibling with IBD"),
]
FLARE_FEATURES = [
    ("score_now", "Current activity score (each point)"),
    ("log2_calprotectin", "Faecal calprotectin (each doubling)"),
    ("calprot_unknown", "No recent calprotectin result"),
    ("biologic", "Needs a biologic (marks harder-to-control disease)"),
    ("crohns", "Crohn's disease (rather than colitis)"),
    ("child", "Under 18"),
]


def load(data_dir):
    p = pd.read_csv(os.path.join(data_dir, "ibdmdb_participants.csv"))
    v = pd.read_csv(os.path.join(data_dir, "ibdmdb_visits.csv"))
    return p, v


def triage_table(p):
    t = p[p["calprotectin"].notna()].copy()
    t["log2_calprotectin"] = np.log2(t["calprotectin"].clip(lower=5))
    t["under_25"] = (t["age"].fillna(30) < 25).astype(int)
    return t, t["ibd"].values, np.arange(len(t))


def flare_table(v):
    t = v[v["next_active"].notna() & v["weeks_to_next"].between(1, 8)].copy()
    t["active_now"] = t["active"]
    t["score_now"] = t["score"]
    t["calprot_unknown"] = t["calprotectin"].isna().astype(int)
    t["log2_calprotectin"] = np.log2(t["calprotectin"].fillna(50).clip(lower=5))
    for c in ["biologic", "immunomod", "asa5", "steroid"]:
        t[c] = t[c].fillna(0)
    t["crohns"] = (t["diagnosis"] == "CD").astype(int)
    t["child"] = (t["age"].fillna(30) < 18).astype(int)
    return t, t["next_active"].astype(int).values, t["pid"].values


def calibration(y, prob, bins=5):
    b = np.clip((prob * bins).astype(int), 0, bins - 1)
    out = []
    for k in range(bins):
        m = b == k
        if m.any():
            out.append({"band": f"{k*100//bins}-{(k+1)*100//bins}%", "n": int(m.sum()),
                        "predicted": round(float(prob[m].mean()), 3), "observed": round(float(y[m].mean()), 3)})
    return out


def cross_validate(X, y, groups, make_model, grouped):
    """Out-of-fold predictions: each person is scored by a model that never saw them."""
    prob = np.zeros(len(y))
    splitter = GroupKFold(n_splits=5) if grouped else StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    split = splitter.split(X, y, groups) if grouped else splitter.split(X, y)
    for tr, te in split:
        m = make_model()
        m.fit(X[tr], y[tr])
        prob[te] = m.predict_proba(X[te])[:, 1]
    return prob


def fit_task(name, t, y, groups, features, grouped, C):
    ids = [f for f, _ in features]
    X = t[ids].astype(float).values
    mu, sd = X.mean(axis=0), X.std(axis=0)
    sd[sd == 0] = 1
    Xs = (X - mu) / sd
    lr = lambda: LogisticRegression(C=C, max_iter=5000)
    gb = lambda: HistGradientBoostingClassifier(max_depth=3, learning_rate=0.05, max_iter=150, random_state=SEED)
    p_lr = cross_validate(Xs, y, groups, lr, grouped)
    p_gb = cross_validate(X, y, groups, gb, grouped)
    final = lr().fit(Xs, y)
    # turn standardised weights back into "per unit" weights the app can use directly
    w = final.coef_[0] / sd
    b0 = float(final.intercept_[0] - np.sum(final.coef_[0] * mu / sd))
    fpr, tpr, _ = roc_curve(y, p_lr)
    keep = np.unique(np.linspace(0, len(fpr) - 1, min(40, len(fpr))).astype(int))
    res = {
        "task": name, "n_rows": int(len(y)), "n_people": int(len(np.unique(groups))), "outcome_rate": round(float(y.mean()), 3),
        "auroc_logistic": round(float(roc_auc_score(y, p_lr)), 3),
        "auroc_boosted_trees": round(float(roc_auc_score(y, p_gb)), 3),
        "brier_logistic": round(float(brier_score_loss(y, p_lr)), 3),
        "intercept": round(b0, 4),
        "features": [{"id": f, "label": lab, "w": round(float(wi), 4), "mean": round(float(m), 4)}
                     for (f, lab), wi, m in zip(features, w, mu)],
        "roc": [[round(float(fpr[i]), 3), round(float(tpr[i]), 3)] for i in keep],
        "calibration": calibration(y, p_lr),
    }
    return res, p_lr


def rule_check(y, flag):
    tp = int(((flag == 1) & (y == 1)).sum()); fn = int(((flag == 0) & (y == 1)).sum())
    tn = int(((flag == 0) & (y == 0)).sum()); fp = int(((flag == 1) & (y == 0)).sum())
    return {"tp": tp, "fn": fn, "tn": tn, "fp": fp,
            "sensitivity": round(tp / max(1, tp + fn), 3), "specificity": round(tn / max(1, tn + fp), 3)}


def cohort_charts(p, v):
    """Small summary numbers (no individual rows) for the Analytics screen."""
    bins = [0, 50, 100, 250, 10000]
    labels = ["under 50", "50-99", "100-250", "over 250"]
    calp = {}
    for dx, name in [("nonIBD", "No IBD"), ("UC", "Ulcerative colitis"), ("CD", "Crohn's disease")]:
        s = p.loc[(p.diagnosis == dx) & p.calprotectin.notna(), "calprotectin"]
        calp[name] = pd.cut(s, bins, labels=labels, right=False).value_counts().reindex(labels).astype(int).tolist()
    vv = v[v.week.notna() & (v.week >= 0)].copy()
    vv["block"] = (vv.week // 8).astype(int).clip(upper=6)
    act = {}
    for dx, name in [("UC", "Ulcerative colitis"), ("CD", "Crohn's disease")]:
        s = vv[vv.diagnosis == dx].groupby("block")["active"].mean()
        act[name] = [round(float(s.get(k, np.nan)) * 100, 1) if k in s.index else None for k in range(7)]
    meds = {lab: int(v.groupby("pid")[c].max().fillna(0).sum()) for c, lab in
            [("asa5", "5-ASA"), ("steroid", "Steroid / immunosuppressant"), ("immunomod", "Thiopurine / methotrexate"), ("biologic", "Biologic")]}
    return {
        "people": p.diagnosis.value_counts().rename({"CD": "Crohn's disease", "UC": "Ulcerative colitis", "nonIBD": "No IBD"}).to_dict(),
        "calprotectin_bands": {"labels": labels, "groups": calp},
        "active_by_8_weeks": {"labels": [f"wk {k*8}-{k*8+7}" for k in range(6)] + ["wk 48+"], "groups": act},
        "people_ever_on": meds,
        "visits": int(len(v)),
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default=os.path.join(ROOT, "data"))
    ap.add_argument("--out", default=os.path.join(HERE, "output"))
    ap.add_argument("--js", default=os.path.join(ROOT, "js", "weights.js"), help="where to write the app's weights file ('' to skip)")
    a = ap.parse_args(argv)
    p, v = load(a.data)

    tt, ty, tg = triage_table(p)
    triage, _ = fit_task("IBD triage (IBD vs no IBD)", tt, ty, tg, TRIAGE_FEATURES, grouped=False, C=1.0)
    # the York faecal calprotectin care pathway threshold (100 micrograms/g) on the same people
    triage["york_rule_100"] = rule_check(ty, (tt.calprotectin >= 100).astype(int).values)
    triage["calprotectin_50"] = rule_check(ty, (tt.calprotectin >= 50).astype(int).values)

    ft, fy, fg = flare_table(v)
    flare, _ = fit_task("Flare at next visit (IBD)", ft, fy, fg, FLARE_FEATURES, grouped=True, C=0.5)
    # simple rule for comparison: "next visit will look like this visit"
    flare["persistence_rule"] = rule_check(fy, ft.active_now.values)

    res = {"source": "IBDMDB / HMP2 (Lloyd-Price et al., Nature 2019), ibdmdb.org",
           "triage": triage, "flare": flare, "cohort": cohort_charts(p, v)}
    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, "results.json"), "w") as fh:
        json.dump(res, fh, indent=2)
    if a.js:
        with open(a.js, "w") as fh:
            fh.write("/* weights.js - written by model/train_model.py from the open IBDMDB/HMP2 data. Do not edit by hand:\n"
                     " * re-run the script (or the Colab notebook) instead. */\n")
            fh.write("(function (g) { g.IBD_WEIGHTS = " + json.dumps(res, indent=1) + ";\n"
                     "  if (typeof module !== 'undefined') module.exports = g.IBD_WEIGHTS; })(typeof window !== 'undefined' ? window : globalThis);\n")

    for k in ["triage", "flare"]:
        r = res[k]
        print(f"{r['task']}: {r['n_rows']} rows from {r['n_people']} people, outcome rate {r['outcome_rate']:.2f}")
        print(f"  AUROC logistic {r['auroc_logistic']:.3f} | boosted trees {r['auroc_boosted_trees']:.3f} | Brier {r['brier_logistic']:.3f}")
        for f in r["features"]:
            print(f"    {f['label']:<48} {f['w']:+.3f}")
    print("  York rule (calprotectin >= 100):", triage["york_rule_100"])
    print("  Persistence rule (flare):", flare["persistence_rule"])
    return res


if __name__ == "__main__":
    main()
