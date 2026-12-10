# Tavern Judge — GenLayer Portal Submission Packs

Prepared 10 Dec 2026. **Not submitted** — Beny submits / gives explicit OK
on final text. Portal: https://portal.genlayer.foundation/submit-contribution
GLP has no guaranteed monetary value; framed honestly.

Common facts (verified):
- Live app: https://tavern-judge.vercel.app
- Repo: https://github.com/Beny25/tavern-judge
- Contract (StudioNet, chain 61999):
  `0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9`
  https://explorer-studio.genlayer.com/address/0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9
- Deploy tx (v3): `0xc4ac908276ebc7801c1dec9afbb0225b4c060f1fcca8c804864397a0b83fd50c`
- v3 casual case #0: Indonesian, zero stake both sides, verdict **A, 70%**,
  Indonesian reasoning on-chain, contract balance stayed 0 (no payout).
  - open: `0x722e7f3a4bcd3d85354ca6f87ebe43d7678e0644588b51ce91754a63c2e41c24`
  - accept: `0xca98172dbd59f0fcfed156f6f9dde5984bb96f7d2138d20e00902369fe5afc8b`
  - settle: `0xc498fb7bb24996fbe727b10f90641b967476d9ec2e438ee63f68228bb205eee2`
- v3 staked case #1: public challenge, 1 GEN each side, verdict
  **SPLIT, 86%**, both stakes refunded after finalization.
  - open: `0xb2537b82af01ee9d9f047a6dd65905dc62f1eed0efaf81536a4ebcfd10768e08`
  - accept: `0x7e53b77b17636737223dd3ad5555c4f74c6ca4d3eb1d4448a53184dbebfe8dfc`
  - settle: `0x0c23a76b0f414e5108320c0862423bee870b37cd255b5a8470be3698c2955899`
- Demo video: https://youtu.be/ch_cfqSjLg0 (~58s, EN narration +
  Indonesian subtitles; source files `demo-16x9.mp4` / `demo-9x16.mp4`).

---

## A. Projects pack (full application)

**Title (form-ready):**
Tavern Judge — symmetric dispute escrow settled by a GenLayer AI judge

**Short description (form-ready):**
Tavern Judge is a mobile-first dApp where two people settle a dispute at
the tavern in three modes — Casual (free practice, no stake), Public
challenge (open table), and Direct challenge (named wallet). Both sides
tell their story in any language, and a GenLayer Intelligent Contract AI
judge decides A, B, or SPLIT. No fee, no admin — nobody can touch the
escrow outside the rules.

**Long description (form-ready):**
Tavern Judge ("Settle it at the tavern") is a complete consumer dApp on
GenLayer StudioNet, built around a masked-bandit Robin Hood identity:
fair rules for ordinary people, and the tavern takes nothing.

How it works:
0. The app opens with an in-app tutorial (connect + faucet, pick a mode,
   tell your story, judge decides) and optional synthesized tavern
   background music (WebAudio, starts only on tap, low volume, mute
   toggle).
1. Party A opens a case in one of three modes — Casual (no stake,
   practice verdict), Public challenge (staked, no address needed), or
   Direct challenge (staked, named Party B) — and writes a claim and
   evidence in any language (public on-chain, length-capped).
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

Proof it works: v3 casual case #0 was argued entirely in Indonesian
with zero stake and settled A at 70% confidence with Indonesian
reasoning, contract balance staying 0; v3 staked public case #1
settled SPLIT at 86% with both 1 GEN stakes refunded. On v2, a public
challenge settled A at 82% and a third wallet's late accept reverted
with zero GEN escrowed. The v1 contract
(0xC8eFc9b29438CE4574136447d5366CFd109435a2) keeps its 2 settled
cases as archive/proof.

Frontend: Vite + React + TypeScript + genlayer-js, mobile-first
Midnight Tavern charcoal/gold design, in-app tutorial with mode cards,
synthesized WebAudio tavern music (tap-to-start, mute toggle), case
list with filters, last-known-good cache with honest stale notes when
RPC fails, wallet connect with chain 61999 add/switch, in-app test GEN
faucet, fee estimate before signing.

Honest limits: StudioNet is a testnet and GEN here has no real
monetary value. The AI verdict is consensus of validator LLMs, not a
court or legal arbitration. Claims and evidence are public on-chain.

**Links (form-ready):**
- Live demo: https://tavern-judge.vercel.app
- GitHub: https://github.com/Beny25/tavern-judge
- Contract: https://explorer-studio.genlayer.com/address/0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9
- Demo video: https://youtu.be/ch_cfqSjLg0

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
parties (named opponent or open public challenge) — or runs a no-stake
casual practice dispute on a separate path — collects both claims and
evidence in any language, and settles by AI judge consensus
(A / B / SPLIT) with no fee and no admin. Drop it into any app that
needs fair two-sided dispute resolution.

**Long description (form-ready):**
This contract is a reusable dispute-resolution primitive for GenLayer,
submitted on its own merits, independent of any particular frontend
(our Tavern Judge dApp is just one consumer of it).

The pattern it teaches:
- Casual practice path: `open_casual_case` (non-payable) runs the same
  claim/accept/verdict flow with zero stake and no payout
  (`NO_PAYOUT_CASUAL`), rate-limited per opener (5-minute cooldown), so
  learning never disturbs escrow rules. Casual accepts must attach
  exactly 0 value; unaccepted casual cases expire with nothing to refund.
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
  leader output is rejected by validators. Claims may be in any
  language; the prompt asks for reasoning in the claims' language
  (verified live with an Indonesian casual case).
- Safe value flow: state flips to SETTLED before any transfer is
  emitted; winner takes both stakes, SPLIT refunds each side;
  `reclaim_timeout` refunds the opener if the opponent never accepts.
  There is no owner, no admin, and no withdrawal path — the deployer
  cannot touch escrow.
- Honest payout semantics: status records PAYOUT_DISPATCHED at emit
  time; funds land on finalization. Verified live: v3 staked case #1
  settled SPLIT at 86% with refunds landing after finalization, and
  casual case #0 settled with zero GEN ever held by the contract.

Bounds: stake 0.001–100 GEN, response window 1 hour–7 days, title
≤120 chars. Logic tests (mock judge) cover settle A, SPLIT refunds,
unequal-stake rejection, self-opponent rejection, wrong acceptor,
early/late reclaim, double-settle rejection, verdict normalization,
tag neutralization, public challenge (zero-opponent open, first
accept seats B, opener self-accept rejection, second-accept
rejection, public reclaim), and casual mode (zero-stake open/accept/
settle with no payments, stake-on-casual rejection, cooldown,
named casual, casual expiry).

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
# 0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9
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
# -> verdict + confidence + reasoning stored on-chain;
#    winner emitted both stakes (lands on finalization),
#    SPLIT refunds each side.

# Casual practice (no stake, no payout, any language):
open_casual_case(opponent="0x0000...0000", title="Latihan: siapa benar?",
                 claim="Saya sudah bayar, ada struk.",
                 evidence="Struk pembayaran berhasil.", window_seconds=3600)
# accept_case with value = 0, then settle -> practice verdict,
# payout_status = "NO_PAYOUT_CASUAL", contract never holds GEN.

# Views: get_case(case_id), get_case_count(), get_cases(offset, limit)
# Timeout: reclaim_timeout(case_id) refunds A if B never accepted.
```

**Links (form-ready):**
- Contract source: https://github.com/Beny25/tavern-judge/blob/main/contracts/tavern_judge.py
- Tests: https://github.com/Beny25/tavern-judge/blob/main/tests/test_tavern_judge.py
- Deployed contract: https://explorer-studio.genlayer.com/address/0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9
- Example consumer app: https://tavern-judge.vercel.app

---

## Submission checklist (Beny)
1. ~~Upload demo video~~ Done: https://youtu.be/ch_cfqSjLg0 (link in both packs).
2. Submit Projects pack (max 2/week) — Beny submits or explicit OK.
3. Submit Intelligent Contracts pack separately.
4. GLP = community points, no guaranteed monetary value.
