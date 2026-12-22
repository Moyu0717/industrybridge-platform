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
