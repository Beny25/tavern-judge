# Tavern Judge — GenLayer Portal Submission Packs

Prepared 10 Dec 2026. **Not submitted** — Beny submits / gives explicit OK
on final text. Portal: https://portal.genlayer.foundation/submit-contribution
GLP has no guaranteed monetary value; framed honestly.

Common facts (verified):
- Live app: https://tavern-judge.vercel.app
- Repo: https://github.com/Beny25/tavern-judge
- Contract (StudioNet, chain 61999):
  `0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486`
  https://explorer-studio.genlayer.com/address/0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486
- Deploy tx: `0x25d3a4be99ae4f85977137d96c1c4fdd0e9ddd041c806119af27e04b34479d9c`
- Real settled case #0: 1 GEN each side, verdict **A, 75% confidence**,
  reasoning stored on-chain; payout landed after finalization.
  - open: `0xad27e1028174614bc7ec52be64ffdc6fcfbf482246b1248f57fb8b10aac54968`
  - accept: `0x7707261ca40c5696b1ff7858d7555cb710bfe0c4b8b30222ffc7650df26edf36`
  - settle: `0x66289ee05a6927da6d721025683f1677cc92fb4d288169e8a382b5c4915367d6`
- Demo video: `demo-16x9.mp4` / `demo-9x16.mp4` (~58s, EN narration +
  Indonesian subtitles) — upload link to fill in before submitting.

---

## A. Projects pack (full application)

**Title (form-ready):**
Tavern Judge — symmetric dispute escrow settled by a GenLayer AI judge

**Short description (form-ready):**
Tavern Judge is a mobile-first dApp where two people settle a dispute at
the tavern: both stake exactly the same GEN, both tell their story, and a
GenLayer Intelligent Contract AI judge decides A, B, or SPLIT. No fee, no
admin — nobody can touch the escrow outside the rules.

**Long description (form-ready):**
Tavern Judge ("Settle it at the tavern") is a complete consumer dApp on
GenLayer StudioNet, built around a masked-bandit Robin Hood identity:
fair rules for ordinary people, and the tavern takes nothing.

How it works:
1. Party A opens a case — stakes GEN, writes a claim and evidence
   (public on-chain, length-capped), and either names Party B or opens
   a public challenge with no address needed.
2. Party B (named opponent, or first wallet to take the public
   challenge) accepts by staking exactly the same amount (symmetry
   enforced on-chain, so there is no rich-side advantage) and answers
   with a counter-claim and evidence. If nobody accepts before the
   deadline, A reclaims the stake.
3. Anyone can call settle(). GenLayer validators each run the judge
   prompt independently; consensus compares only the verdict enum —
   A, B, or SPLIT — never the reasoning text byte-for-byte.
4. The winner receives both stakes; SPLIT refunds each side. There is
   no platform fee and no admin/owner withdrawal path at all.

Anti-abuse and honesty by design: named opponent or public challenge
(opener cannot accept own challenge; first accept wins, later accepts
revert without escrowing GEN), stake bounds
(0.001–100 GEN), response window (1 hour–7 days), text caps, evidence
wrapped as untrusted tagged data in the judge prompt
(prompt-injection resistant), state flips before any transfer is
emitted, and the UI labels "payout dispatched" honestly — the transfer
lands after finalization, which we verified in our live smoke dispute.

Proof it works: public-challenge case #0 on the v2 contract settled
end-to-end — A opened with no opponent address, a second wallet
accepted and was seated as B, 1 GEN staked by each side, verdict A
at 82% confidence, reasoning stored on-chain, payout landed after
finalization. A third wallet's late accept reverted with zero GEN
escrowed (balance unchanged). The v1 contract
(0xC8eFc9b29438CE4574136447d5366CFd109435a2) keeps its 2 settled
cases as archive/proof.

Frontend: Vite + React + TypeScript + genlayer-js, mobile-first
Midnight Tavern charcoal/gold design, case list with filters,
last-known-good cache with honest stale notes when RPC fails, wallet
connect with chain 61999 add/switch, fee estimate before signing.

Honest limits: StudioNet is a testnet and GEN here has no real
monetary value. The AI verdict is consensus of validator LLMs, not a
court or legal arbitration. Claims and evidence are public on-chain.

**Links (form-ready):**
- Live demo: https://tavern-judge.vercel.app
- GitHub: https://github.com/Beny25/tavern-judge
- Contract: https://explorer-studio.genlayer.com/address/0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486
- Demo video: [fill YouTube/X link after upload]

**Tech stack line:** GenLayer Intelligent Contract (Python), genlayer-js,
Vite, React, TypeScript, Vercel. StudioNet chain 61999.

---

## B. Intelligent Contracts pack (standalone reusable primitive)

Framing per Beny: the contract as a **standalone, reusable, educational
primitive** — not the whole application. Any frontend or protocol can
embed it.

**Title (form-ready):**
Symmetric Two-Sided Dispute Escrow with AI Judge — a reusable GenLayer
Intelligent Contract primitive

**Short description (form-ready):**
A standalone Intelligent Contract that escrows equal stakes from two
parties (named opponent or open public challenge), collects both
claims and evidence, and settles by AI
judge consensus (A / B / SPLIT) with no fee and no admin. Drop it into
any app that needs fair two-sided dispute resolution.

**Long description (form-ready):**
This contract is a reusable dispute-resolution primitive for GenLayer,
submitted on its own merits, independent of any particular frontend
(our Tavern Judge dApp is just one consumer of it).

The pattern it teaches:
- Symmetric escrow: `open_case` (payable) stakes GEN and names the
  opponent — or passes the zero address for a public challenge, where
  the first non-opener wallet to `accept_case` is seated as Party B;
  `accept_case` (payable) requires exactly the same stake —
  fairness is enforced by the contract, not by trust.
- Structured argument: each side stores a claim (≤1,000 chars) and
  evidence (≤2,000 chars); `submit_evidence` allows updates before
  settlement; everything is public and length-capped to bound prompt
  size and cost.
- AI judging with the Equivalence Principle: `settle` runs the judge
  prompt via a custom leader/validator nondet block. Validators re-run
  the prompt independently and consensus compares only the normalized
  verdict enum (A / B / SPLIT) plus clamped confidence — reasoning text
  is stored for transparency but never compared byte-wise.
- Prompt-injection resistance: all user text is wrapped in delimited
  tags and framed as untrusted data, never instructions; malformed
  leader output is rejected by validators.
- Safe value flow: state flips to SETTLED before any transfer is
  emitted; winner takes both stakes, SPLIT refunds each side;
  `reclaim_timeout` refunds the opener if the opponent never accepts.
  There is no owner, no admin, and no withdrawal path — the deployer
  cannot touch escrow.
- Honest payout semantics: status records PAYOUT_DISPATCHED at emit
  time; funds land on finalization. Verified live: public-challenge
  case #0 settled A at 82% confidence and the 2 GEN payout landed
  after finalization.

Bounds: stake 0.001–100 GEN, response window 1 hour–7 days, title
≤120 chars. Logic tests (mock judge) cover settle A, SPLIT refunds,
unequal-stake rejection, self-opponent rejection, wrong acceptor,
early/late reclaim, double-settle rejection, verdict normalization,
tag neutralization, and public challenge (zero-opponent open, first
accept seats B, opener self-accept rejection, second-accept
rejection, public reclaim).

Reuse ideas: marketplace order disputes, freelance milestone escrow,
betting/prediction settlement between two parties, DAO member
grievances, game wager resolution — anywhere two sides can state a
claim and evidence in text.

Honest limits: testnet GEN has no real value; the verdict is
validator-LLM consensus, not legal arbitration; evidence is public
on-chain, so no private data; prompt injection is resisted, not
proven impossible.

**Usage example (form-ready):**

```python
# Deployed on StudioNet (chain 61999):
# 0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486
#
# 1) Party A opens a case (payable — msg.value is the stake).
#    opponent = an address for a named dispute, or the zero address
#    for a public challenge (first non-A wallet to accept becomes B):
open_case(
    opponent="0x0000000000000000000000000000000000000000",
    title="Who paid for the tavern round?",
    claim="I paid 1 GEN for both drinks and B promised to repay half.",
    evidence="Bar tab receipt #42 shows my wallet paid at 21:03.",
    window_seconds=3600,
)  # value = 1 GEN  -> returns case_id 0

# 2) Party B accepts with EXACTLY the same stake:
accept_case(case_id=0,
            claim="I already repaid in cash at the table.",
            evidence="The bartender saw me hand over coins.")
# value = 1 GEN (any other amount reverts)

# 3) Anyone settles; validators judge independently:
settle(case_id=0)
# -> verdict "A", confidence 82, reasoning stored on-chain,
#    both stakes emitted to A (lands on finalization)

# Views: get_case(case_id), get_case_count(), get_cases(offset, limit)
# Timeout: reclaim_timeout(case_id) refunds A if B never accepted.
```

**Links (form-ready):**
- Contract source: https://github.com/Beny25/tavern-judge/blob/main/contracts/tavern_judge.py
- Tests: https://github.com/Beny25/tavern-judge/blob/main/tests/test_tavern_judge.py
- Deployed contract: https://explorer-studio.genlayer.com/address/0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486
- Example consumer app: https://tavern-judge.vercel.app

---

## Submission checklist (Beny)
1. Upload demo video (YouTube/X), paste link into both packs.
2. Submit Projects pack (max 2/week) — Beny submits or explicit OK.
3. Submit Intelligent Contracts pack separately.
4. GLP = community points, no guaranteed monetary value.
