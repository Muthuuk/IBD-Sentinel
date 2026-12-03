/* weights.js - written by model/train_model.py from the open IBDMDB/HMP2 data. Do not edit by hand:
 * re-run the script (or the Colab notebook) instead. */
(function (g) { g.IBD_WEIGHTS = {
 "source": "IBDMDB / HMP2 (Lloyd-Price et al., Nature 2019), ibdmdb.org",
 "triage": {
  "task": "IBD triage (IBD vs no IBD)",
  "n_rows": 98,
  "n_people": 98,
  "outcome_rate": 0.755,
  "auroc_logistic": 0.749,
  "auroc_boosted_trees": 0.747,
  "brier_logistic": 0.164,
  "intercept": -2.6492,
  "features": [
   {
    "id": "log2_calprotectin",
    "label": "Faecal calprotectin (each doubling)",
    "w": 0.5089,
    "mean": 6.5049
   },
   {
    "id": "diarrhoea_2wk",
    "label": "Diarrhoea in the past 2 weeks",
    "w": 1.0741,
    "mean": 0.6429
   },
   {
    "id": "family_history",
    "label": "Parent or sibling with IBD",
    "w": 0.5009,
    "mean": 0.0714
   }
  ],
  "roc": [
   [
    0.0,
    0.0
   ],
   [
    0.042,
    0.0
   ],
   [
    0.042,
    0.432
   ],
   [
    0.083,
    0.432
   ],
   [
    0.083,
    0.473
   ],
   [
    0.125,
    0.473
   ],
   [
    0.125,
    0.5
   ],
   [
    0.167,
    0.5
   ],
   [
    0.167,
    0.514
   ],
   [
    0.208,
    0.514
   ],
   [
    0.208,
    0.527
   ],
   [
    0.25,
    0.527
   ],
   [
    0.25,
    0.581
   ],
   [
    0.292,
    0.581
   ],
   [
    0.292,
    0.662
   ],
   [
    0.333,
    0.662
   ],
   [
    0.333,
    0.703
   ],
   [
    0.375,
    0.703
   ],
   [
    0.375,
    0.797
   ],
   [
    0.417,
    0.797
   ],
   [
    0.417,
    0.838
   ],
   [
    0.458,
    0.838
   ],
   [
    0.458,
    0.851
   ],
   [
    0.5,
    0.851
   ],
   [
    0.5,
    0.865
   ],
   [
    0.583,
    0.865
   ],
   [
    0.583,
    0.919
   ],
   [
    0.708,
    0.919
   ],
   [
    0.708,
    0.932
   ],
   [
    0.833,
    0.932
   ],
   [
    0.833,
    0.946
   ],
   [
    0.917,
    0.946
   ],
   [
    0.917,
    0.959
   ],
   [
    1.0,
    0.959
   ],
   [
    1.0,
    1.0
   ]
  ],
  "calibration": [
   {
    "band": "0-20%",
    "n": 1,
    "predicted": 0.093,
    "observed": 1.0
   },
   {
    "band": "20-40%",
    "n": 9,
    "predicted": 0.341,
    "observed": 0.444
   },
   {
    "band": "40-60%",
    "n": 7,
    "predicted": 0.501,
    "observed": 0.286
   },
   {
    "band": "60-80%",
    "n": 24,
    "predicted": 0.712,
    "observed": 0.75
   },
   {
    "band": "80-100%",
    "n": 57,
    "predicted": 0.895,
    "observed": 0.86
   }
  ],
  "york_rule_100": {
   "tp": 51,
   "fn": 23,
   "tn": 17,
   "fp": 7,
   "sensitivity": 0.689,
   "specificity": 0.708
  },
  "calprotectin_50": {
   "tp": 59,
   "fn": 15,
   "tn": 16,
   "fp": 8,
   "sensitivity": 0.797,
   "specificity": 0.667
  }
 },
 "flare": {
  "task": "Flare at next visit (IBD)",
  "n_rows": 1149,
  "n_people": 89,
  "outcome_rate": 0.158,
  "auroc_logistic": 0.839,
  "auroc_boosted_trees": 0.814,
  "brier_logistic": 0.1,
  "intercept": -4.4454,
  "features": [
   {
    "id": "score_now",
    "label": "Current activity score (each point)",
    "w": 0.5125,
    "mean": 2.4922
   },
   {
    "id": "log2_calprotectin",
    "label": "Faecal calprotectin (each doubling)",
    "w": 0.1533,
    "mean": 6.1413
   },
   {
    "id": "calprot_unknown",
    "label": "No recent calprotectin result",
    "w": -0.2211,
    "mean": 0.2097
   },
   {
    "id": "biologic",
    "label": "Needs a biologic (marks harder-to-control disease)",
    "w": 0.6176,
    "mean": 0.215
   },
   {
    "id": "crohns",
    "label": "Crohn's disease (rather than colitis)",
    "w": 0.1853,
    "mean": 0.6214
   },
   {
    "id": "child",
    "label": "Under 18",
    "w": -0.2296,
    "mean": 0.4752
   }
  ],
  "roc": [
   [
    0.0,
    0.0
   ],
   [
    0.003,
    0.088
   ],
   [
    0.012,
    0.165
   ],
   [
    0.022,
    0.22
   ],
   [
    0.029,
    0.28
   ],
   [
    0.042,
    0.346
   ],
   [
    0.05,
    0.407
   ],
   [
    0.061,
    0.456
   ],
   [
    0.075,
    0.5
   ],
   [
    0.094,
    0.555
   ],
   [
    0.122,
    0.615
   ],
   [
    0.143,
    0.637
   ],
   [
    0.154,
    0.676
   ],
   [
    0.177,
    0.687
   ],
   [
    0.194,
    0.72
   ],
   [
    0.229,
    0.742
   ],
   [
    0.249,
    0.775
   ],
   [
    0.277,
    0.797
   ],
   [
    0.301,
    0.813
   ],
   [
    0.319,
    0.83
   ],
   [
    0.344,
    0.841
   ],
   [
    0.375,
    0.863
   ],
   [
    0.402,
    0.874
   ],
   [
    0.431,
    0.89
   ],
   [
    0.453,
    0.912
   ],
   [
    0.497,
    0.923
   ],
   [
    0.533,
    0.934
   ],
   [
    0.564,
    0.94
   ],
   [
    0.603,
    0.951
   ],
   [
    0.638,
    0.962
   ],
   [
    0.685,
    0.962
   ],
   [
    0.733,
    0.967
   ],
   [
    0.764,
    0.978
   ],
   [
    0.804,
    0.978
   ],
   [
    0.835,
    0.984
   ],
   [
    0.861,
    0.989
   ],
   [
    0.899,
    0.995
   ],
   [
    0.922,
    0.995
   ],
   [
    0.954,
    1.0
   ],
   [
    1.0,
    1.0
   ]
  ],
  "calibration": [
   {
    "band": "0-20%",
    "n": 895,
    "predicted": 0.074,
    "observed": 0.074
   },
   {
    "band": "20-40%",
    "n": 138,
    "predicted": 0.286,
    "observed": 0.333
   },
   {
    "band": "40-60%",
    "n": 59,
    "predicted": 0.485,
    "observed": 0.525
   },
   {
    "band": "60-80%",
    "n": 35,
    "predicted": 0.694,
    "observed": 0.6
   },
   {
    "band": "80-100%",
    "n": 22,
    "predicted": 0.913,
    "observed": 0.818
   }
  ],
  "persistence_rule": {
   "tp": 100,
   "fn": 82,
   "tn": 872,
   "fp": 95,
   "sensitivity": 0.549,
   "specificity": 0.902
  }
 },
 "cohort": {
  "people": {
   "Crohn's disease": 66,
   "Ulcerative colitis": 38,
   "No IBD": 27
  },
  "calprotectin_bands": {
   "labels": [
    "under 50",
    "50-99",
    "100-250",
    "over 250"
   ],
   "groups": {
    "No IBD": [
     16,
     1,
     7,
     0
    ],
    "Ulcerative colitis": [
     9,
     2,
     8,
     9
    ],
    "Crohn's disease": [
     6,
     6,
     26,
     8
    ]
   }
  },
  "active_by_8_weeks": {
   "labels": [
    "wk 0-7",
    "wk 8-15",
    "wk 16-23",
    "wk 24-31",
    "wk 32-39",
    "wk 40-47",
    "wk 48+"
   ],
   "groups": {
    "Ulcerative colitis": [
     14.5,
     3.3,
     14.5,
     13.6,
     13.6,
     25.9,
     18.2
    ],
    "Crohn's disease": [
     23.9,
     14.6,
     17.9,
     13.0,
     16.9,
     22.7,
     28.0
    ]
   }
  },
  "people_ever_on": {
   "5-ASA": 34,
   "Steroid / immunosuppressant": 59,
   "Thiopurine / methotrexate": 23,
   "Biologic": 28
  },
  "visits": 1420
 }
};
  if (typeof module !== 'undefined') module.exports = g.IBD_WEIGHTS; })(typeof window !== 'undefined' ? window : globalThis);
