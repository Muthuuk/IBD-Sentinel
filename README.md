# IBD-Sentinel

**AI agent for Crohn's disease, ulcerative colitis and stoma care** (ABH 2027 research prototype)

[![Open in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/Muthuuk/IBD-Sentinel/blob/main/notebooks/IBD_Sentinel_Colab.ipynb)
[![Live app](https://img.shields.io/badge/Live%20app-ibd--sentinel.onrender.com-2A9D8F)](https://ibd-sentinel.onrender.com)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24791556.svg)](https://doi.org/10.5281/zenodo.24791556)
[![Licence: MIT](https://img.shields.io/badge/Licence-MIT-blue)](LICENSE)

| | |
|---|---|
| **Try the live app** | https://ibd-sentinel.onrender.com (the free host can take up to a minute to wake up) |
| **Run the models in Google Colab** | [Open the notebook in Colab](https://colab.research.google.com/github/Muthuuk/IBD-Sentinel/blob/main/notebooks/IBD_Sentinel_Colab.ipynb): re-fits the two models on the open IBDMDB/HMP2 data and draws the analytics charts. Press **Runtime → Run all**. |
| **User guide** | [guide.html](https://ibd-sentinel.onrender.com/guide.html) |
| **Give feedback** | [Clinician evaluation form](https://ibd-sentinel.onrender.com/feedback.html) (about 5 minutes, anonymous) |

## What it does

IBD-Sentinel supports the whole patient journey in inflammatory bowel disease (IBD):

- **Symptom triage:** bowel-cancer red flags first, then the York faecal calprotectin pathway and a model estimate of the chance of IBD
- **Activity scores:** Harvey-Bradshaw Index (Crohn's), partial Mayo score (colitis) and the Truelove and Witts check for acute severe colitis
- **Flare forecasting**, **treatment planning** with a pre-biologic safety check, and the **gut-spine link** with ankylosing spondylitis
- **Stoma care** (including high-output stoma), **prevention planning**, monitoring charts and cohort analytics

Every answer comes with an *agent trace* (Perceive → Plan → Act → Check → Explain), so you can see how it was reached. Hard safety rules always override the models.

## Data

The triage and flare models are fitted on the open **IBDMDB / HMP2** cohort (Lloyd-Price et al., *Nature* 2019). No patient data are collected by the app.

## Important

IBD-Sentinel is a research prototype for evaluation only. It is **not a medical device** and must not be used for real care decisions.

## Author and citation

Prof Muthu Ramachandran, Forti5 Technologies Ltd and CAIDS, University of South Africa (ORCID [0000-0002-5303-3100](https://orcid.org/0000-0002-5303-3100)).
Please cite the Zenodo DOI [10.5281/zenodo.24791556](https://doi.org/10.5281/zenodo.24791556) (details in [CITATION.cff](CITATION.cff)). Accompanies an ABH 2027 conference paper: [ABH 2027, Rome, 22-23 July 2027](https://abh.scitevents.org/Home.aspx).
