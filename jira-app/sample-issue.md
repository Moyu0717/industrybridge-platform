# Sample issue (demo data, fictional company)

**Summary:** Cut false calls on solder joint inspection without letting defects through

**Description:**

We are a (fictional) PCB assembler for automotive body electronics in Melaka. On SMT line 3 the AOI machine flags
about 6,000 solder joints per shift as suspect, but around 92% of them are fine. Two operators per shift re-check every
flagged joint under a microscope. Real defects still get through: insufficient solder and bridging on 0.5 mm pitch
QFP parts.

We want a second opinion on the AOI images, using computer vision / deep learning, that halves false calls with zero
extra escapes. It must run on-premise: board designs are confidential. We have about 250,000 labelled images
(pass / fail) and the AOI XML results.

## Sample proposals (for the Proposals tab)

Paste each block below as its own comment on the issue (one line per field, as shown), then open the
**Proposals** tab and click **Compare proposals**.

1.

```
Proposal: Melaka Vision Lab (university research group)
Price: RM 68,000
Timeline: 12 weeks
Approach: Train a deep learning second-opinion classifier on the 250,000 labelled AOI images and the AOI XML results, tuned per defect type (insufficient solder, bridging on 0.5 mm pitch QFP). Threshold is set for zero extra escapes, and we expect to halve false calls. Runs on-premise on one edge GPU server next to the AOI machine on SMT line 3; no board images leave the factory. Computer vision explanations (heatmaps) for operators.
Team: 2 senior lecturers, 1 postdoc, 2 final-year students
Support: 6 months
IP: client owns the trained model; the lab may publish anonymised results
Agent: https://ib-sponsor-scout.netlify.app/sponsor_scout
```

2.

```
Proposal: QuickVision Cloud (fictional SaaS)
Price: RM 22,000
Timeline: 3 weeks
Approach: Upload AOI images to our cloud AI service for defect classification.
```

3.

```
Proposal: Penang Line Automation (fictional integrator)
Price: RM 52,000
Timeline: 4 months
Approach: Re-tune the AOI machine thresholds and add a rule-based second check on the AOI XML results for solder joints, on-premise, integrated with the AOI machine software. Operators keep re-checking QFP parts.
Team: 3 automation engineers
Support: 12 months
IP: integrator keeps the rule library, client gets a licence
```
