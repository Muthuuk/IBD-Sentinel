"""
build_dataset.py - turns the open IBDMDB / HMP2 metadata file into two small,
clinic-style tables that IBD-Sentinel learns from.

Where the data comes from (in plain English):
  The Inflammatory Bowel Disease Multi'omics Database (IBDMDB), part of the
  Integrative Human Microbiome Project (HMP2), followed 132 people for up to a
  year: people with Crohn's disease, people with ulcerative colitis, and people
  who were referred for bowel symptoms but turned out NOT to have IBD.
  Lloyd-Price J. et al. (2019) Multi-omics of the gut microbial ecosystem in
  inflammatory bowel diseases. Nature 569, 655-662.
  Download page: https://ibdmdb.org  (file: hmp2_metadata.csv)

What this script keeps:
  Only everyday clinical items a GP or IBD nurse would recognise: age, sex,
  faecal calprotectin, recent diarrhoea, family history, activity scores
  (Harvey-Bradshaw Index for Crohn's, SCCAI for colitis) and current medicines.
  The study IDs are replaced with P001, P002 ... so the output carries no
  original identifiers.

Outputs:
  data/ibdmdb_participants.csv  one row per person   (for the IBD triage model)
  data/ibdmdb_visits.csv        one row per clinic visit (for the flare model)

Run:  python model/build_dataset.py path/to/hmp2_metadata.csv
"""
import argparse
import os

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")

# Medicine columns in the IBDMDB medication form, grouped the way an IBD team thinks about them.
MED_GROUPS = {
    "steroid": ["Prednisone", "Entocort (Budesonide)", "Solumedrol (Medrol)", "IV steroids"],
    "biologic": ["Remicade (Infliximab)", "Humira (Adalimumab)", "Cimzia (Certlizumab)", "Tysabri (Natalizumab)"],
    "immunomod": ["Azathioprine (Imuran, Azasan)", "Methotrexate", "Mercaptopurine (Purinethol, 6MP)"],
    "asa5": ["Asacol (mesalamine)", "Pentasa (mesalamine)", "Lialda (mesalamine)", "Apriso (mesalamine)",
             "Colozal (balasalizide)", "Sulfasalizine (Azulfidine)", "Dipentum (olsalazine)"],
}
CURRENT = {"Current", "Taken since last visit"}


def _num(s):
    """Convert to numbers and treat the study's 999 'missing' code as missing."""
    s = pd.to_numeric(s, errors="coerce")
    return s.where(s < 999)


def first_value(x):
    x = x.dropna()
    return x.iloc[0] if len(x) else np.nan


def build(path):
    d = pd.read_csv(path, low_memory=False)
    d = d[d["diagnosis"].isin(["CD", "UC", "nonIBD"])].copy()
    ids = {pid: f"P{i+1:03d}" for i, pid in enumerate(sorted(d["Participant ID"].unique()))}
    d["pid"] = d["Participant ID"].map(ids)
    for c in ["fecalcal", "hbi", "sccai", "consent_age", "week_num"]:
        d[c] = _num(d[c])

    # ---------------- one row per person (triage model) ----------------
    g = d.sort_values("week_num").groupby("pid")
    fam = g[["Parents", "Siblings"]].agg(first_value)
    p = pd.DataFrame({
        "diagnosis": g["diagnosis"].first(),
        "age": g["consent_age"].agg(first_value),
        "male": (g["sex"].first() == "Male").astype(int),
        # first calprotectin on record (micrograms per gram of stool)
        "calprotectin": g["fecalcal"].agg(first_value),
        "diarrhoea_2wk": (g["4) In the past 2 weeks, have you had diarrhea?"].agg(first_value) == "Yes").astype(int),
        "family_history": ((fam["Parents"] == "Yes") | (fam["Siblings"] == "Yes")).astype(int),
        "antibiotics_6m": (g["In the past 6 months, have you used antibiotics?"].agg(first_value) == "Yes").astype(int),
        "nsaid": (g["Do you use non-steroidal anti-inflammatory medications"].agg(first_value) == "Yes").astype(int),
    }).reset_index()
    p["ibd"] = (p["diagnosis"] != "nonIBD").astype(int)

    # ---------------- one row per visit (flare model) ----------------
    ibd = d[d["diagnosis"] != "nonIBD"].copy()
    for grp, cols in MED_GROUPS.items():
        present = [c for c in cols if c in ibd]
        ibd[grp] = np.where(ibd[present].isin(CURRENT).any(axis=1), 1.0,
                            np.where(ibd[present].notna().any(axis=1), 0.0, np.nan))
    ibd["steroid_flag"] = (ibd["Immunosuppressants (e.g. oral corticosteroids)"] == "Yes").astype(float)
    v = ibd.groupby(["pid", "visit_num"]).agg(
        week=("week_num", "min"), diagnosis=("diagnosis", "first"), age=("consent_age", "first"),
        male=("sex", lambda s: float(s.iloc[0] == "Male")), hbi=("hbi", "max"), sccai=("sccai", "max"),
        calprotectin=("fecalcal", "max"), steroid=("steroid", "max"), steroid_flag=("steroid_flag", "max"),
        biologic=("biologic", "max"), immunomod=("immunomod", "max"), asa5=("asa5", "max"),
    ).reset_index().sort_values(["pid", "visit_num"])
    # activity score on the disease's own scale; "active" uses the usual cut-off of 5 on both
    v["score"] = np.where(v["diagnosis"] == "CD", v["hbi"], v["sccai"])
    v = v[v["score"].notna()].copy()
    v["active"] = (v["score"] >= 5).astype(int)
    # carry the last known calprotectin and medicine status forward (as a clinic record would)
    for c in ["calprotectin", "steroid", "biologic", "immunomod", "asa5"]:
        v[c] = v.groupby("pid")[c].ffill()
    v["steroid"] = v[["steroid", "steroid_flag"]].max(axis=1)
    v["calprot_known"] = v["calprotectin"].notna().astype(int)
    v["next_active"] = v.groupby("pid")["active"].shift(-1)
    v["weeks_to_next"] = v.groupby("pid")["week"].shift(-1) - v["week"]
    v = v.drop(columns=["hbi", "sccai", "steroid_flag"])
    return p, v


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("metadata", help="hmp2_metadata.csv downloaded from ibdmdb.org")
    ap.add_argument("--out", default=DATA)
    a = ap.parse_args(argv)
    p, v = build(a.metadata)
    os.makedirs(a.out, exist_ok=True)
    p.to_csv(os.path.join(a.out, "ibdmdb_participants.csv"), index=False)
    v.to_csv(os.path.join(a.out, "ibdmdb_visits.csv"), index=False)
    print(f"participants: {len(p)}  ({p.diagnosis.value_counts().to_dict()})")
    print(f"visits with an activity score: {len(v)}  (with a following visit: {v.next_active.notna().sum()})")


if __name__ == "__main__":
    main()
