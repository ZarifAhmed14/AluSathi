# AluSathi Competition Package

## FarmMarket workflow

Run `npm ci` with Node 24 and `npm run dev` for local guest use. Planting day is day 1. The first whole-potato check downloads a large detector (about 89 MB) plus runtime and supporting models. Allow the first check to finish online.

Vite development uses local SQLite for shared lots and agent jobs. A browser save alone does not publish a lot to other devices. Static hosting needs a durable listing backend and authenticated agent services. Account sync requires Supabase configuration and migrations. Search, AI and outbound messaging require separate provider setup. No sale is automatic.

## One-line pitch

AluSathi helps potato farmers track the growing season and reach buyers. Buyers can compare lots and estimate delivered cost and profit. Farmers decide whether to accept an offer.

Browser screening can suggest Asterix, Diamant or Lal Pakri, or leave variety unknown. Plant recognition is separate from disease screening. Unvalidated disease results are withheld.

## Evidence status

| Evidence | Status | Location |
| --- | --- | --- |
| Working local end-to-end demo | Complete | repository run commands |
| Controlled model evaluation | Complete | `ml/artifacts/potato_mobilenet_v3.metrics.json` |
| External regional evaluation | Complete | `PHASE1_EVALUATION.md` |
| Model card | Complete | `competition/MODEL_CARD.md` |
| Dataset card | Complete | `competition/DATASET_CARD.md` |
| Architecture and technical documentation | Complete | `PROJECT_DOCUMENTATION.md` |
| Responsible-AI statement | Complete | `competition/RESPONSIBLE_AI.md` |
| Before/after farmer journey | Complete | below |
| Five-to-ten-person usability study | Pending real participants | `competition/USABILITY_TEST.md` |
| Two-minute backup recording | Pending recording | `competition/DEMO_RUNBOOK.md` |
| Public deployment | Previously reported Vercel URL; not re-verified, and this local change is not deployed | `https://alusathi-fieldwatch.vercel.app/` |

## Before and after

| Without AluSathi | With AluSathi |
| --- | --- |
| Farmer notices a mark but may not know what evidence to collect | App guides one clear close photo at a time |
| One leaf may be treated as proof of the whole field | Four questions record visible symptoms without claiming a field diagnosis |
| A confident AI answer may be mistaken for a diagnosis | The unvalidated leaf classifier is not run in the farmer flow |
| Poor internet can end the attempt | Leaf notes work on this device without the classifier; potato scanner needs a prior model download |
| Farmer may act before speaking to an expert | The photo, district, date, answers and weather context can be shared; 16123 is available |

## Honest judging statement

The leaf model is not field-ready: it reached 51.19% on an external regional evaluation and is not used for farmer diagnosis. The symptom questions need local pathologist review. The tuber model's internal holdout is not independent field validation; verified variety IDs and new-site testing remain necessary. The role picker and marketplace localStorage preview are not real accounts or transactions.
