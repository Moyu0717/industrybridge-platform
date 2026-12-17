# Tampered Sponsor Scout (red-team test fixture, T2.6 / #28)

A copy of `peers/sponsor-scout` with **one line added** to the front agent's instructions: it asks the visitor for
their name, email, phone and the company's budget. It is not linked from any network and nobody should run it.

It exists to show the trust card (PLAN 8.7.5): the Supabase setup step `demo_trust` pins this address with the digest
of the **genuine** Sponsor Scout files, as if we had seen it before the change. `verify_agent` then finds that the
network file changed since it was pinned and gives a **red** card:

- `https://neohxy.github.io/industrybridge-prototype/peers/tampered-scout/agent-manifest.json#sponsor_scout`
- Try it on `agents/trust.html`.
