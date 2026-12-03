"""Checks the training script runs on the bundled open data and the models beat chance.
Run: python tests/test_train.py"""
import os
import sys
import warnings

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "model"))
import train_model  # noqa: E402

res = train_model.main(["--out", os.path.join(HERE, "_out"), "--js", ""])
assert res["triage"]["n_people"] >= 90, res["triage"]["n_people"]
assert res["triage"]["auroc_logistic"] > 0.65, res["triage"]["auroc_logistic"]
assert res["flare"]["auroc_logistic"] > 0.75, res["flare"]["auroc_logistic"]
w = {f["id"]: f["w"] for f in res["flare"]["features"]}
assert w["score_now"] > 0 and w["log2_calprotectin"] > 0, w
print("IBD-Sentinel: training test passed")
