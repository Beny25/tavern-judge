# Tavern Judge — Public Challenge READ-ONLY Audit

Date: 10 Dec 2026. Requested by Beny. **No code changed, no deploy, no commit.**
Sources read: `contracts/tavern_judge.py`, `app/src/App.tsx`, `BUILD-NOTES.md`,
`DESIGN.md`, `tests/test_tavern_judge.py` (grep).

Proposed flow: A opens a challenge without naming B → challenge appears in the
public list → first wallet to accept becomes B → symmetric stake → existing
dispute / AI consensus / settlement / timeout / payout unchanged.

## Verdict

**Feasible with a minimal contract diff.** Escrow, judge prompt, consensus,
settlement, timeout reclaim, and payout need **zero changes**. Only the entry
door changes: `open_case` learns to accept "no opponent yet", and
`accept_case` learns to seat the first caller as B. A new contract deploy is
required (deployed contracts are immutable); the frontend change is small and
mostly conditional rendering. DESIGN.md already anticipated this ("open invite
link: first distinct wallet to accept becomes B — v1: named opponent"), so
this is the planned v2, not a redesign.

## 1. Current guards (evidence)

Contract `0xC8eFc9b29438CE4574136447d5366CFd109435a2`, StudioNet 61999.

- `open_case(opponent, ...)` — `party_b = Address(opponent)`; only opponent
  guard is `party_b != sender` ("opponent must differ from opener"). Stake
  0.001–100 GEN, window 1h–7d, text caps. Case stored `STATUS_OPEN`,
  `claim_b`/`evidence_b` empty.
- `accept_case(case_id, claim, evidence)` — guards in order: status OPEN →
  `sender == c.party_b` ("only the named opponent can accept") → deadline →
  `value == c.stake` (symmetry). Sets claim/evidence B, status READY.
- `submit_evidence` — A anytime while OPEN/READY before deadline; B only when
  status READY (i.e. after accepting). This already fits public challenge:
  B exists only post-accept, and the READY gate means a not-yet-seated
  stranger can never write evidence.
- `reclaim_timeout` — OPEN + past deadline → REFUNDED, stake back to A.
  Caller is unrestricted (anyone may trigger; funds only ever go to A).
- `settle` — READY only, permissionless, enum-only consensus, state flips
  before `emit_transfer`. Untouched by this feature.
- State: `Case` dataclass has `party_b: Address` (non-optional), no
  "is public" flag. `_view` exposes `party_b` as hex.

Frontend (`app/src/App.tsx`):
- Open form requires `/^0x[0-9a-fA-F]{40}$/` opponent + self-check, sends
  `open_case` with the typed address.
- Accept box renders only when `status OPEN && isB && !expired`; everyone
  else sees "only the named opponent can accept — send them the case link".
- Copy-case-link (`?case=N` deep link) already shipped — the share mechanic
  public challenge needs already exists.
- Filters All/Mine/Awaiting/Ready/Settled; Mine matches party_a/party_b.

## 2. Minimal contract change

Keep the ABI identical. Use the **zero address as sentinel** for "public,
B not seated yet":

1. `open_case`: if `opponent` is the zero address
   (`0x0000000000000000000000000000000000000000`), skip the self-check
   (sender can never be zero) and store `party_b = zero`. Named path
   unchanged. Frontend sends the zero address explicitly — do **not** rely
   on `Address("")` parsing; empty-string behaviour in GenVM `Address` is
   unverified and not worth the risk.
2. `accept_case`: replace the single caller check with:
   - if `c.party_b` is zero (public): require `sender != c.party_a`
     ("opener cannot accept own challenge"), then `c.party_b = sender`
     before flipping to READY;
   - else: existing `sender == c.party_b` check, unchanged.
   All other guards (status, deadline, exact stake) stay in the same order.
3. Optional but recommended: add `is_public: bool` to `Case` + `_view`.
   Without it, a public challenge is indistinguishable from a named case
   once B is seated (party_b filled either way), so the UI badge/history
   ("🌐 public challenge, accepted by …") only works pre-accept. One field,
   set at open, never mutated. Storage layout changes anyway with redeploy,
   so this costs nothing now and is painful later.

Nothing else moves: `submit_evidence`, `reclaim_timeout`, `settle`, prompt,
caps, stake/window bounds — byte-identical.

Race semantics: first-accept-wins falls out of the existing state machine.
Accepts are ordered transactions; the first flips OPEN→READY, every later
accept reverts on "case is not open for acceptance". No new locking needed.
One behaviour to verify in tests (see §5): what happens to the GEN attached
to a reverted second accept on StudioNet — expected not escrowed, but prove
it, don't assume it.

## 3. Frontend change

- Open form: mode toggle **Named opponent / 🌐 Public challenge**. Public
  mode hides the address field, skips address validation, sends zero address,
  copy explains "first wallet to match your stake becomes Party B".
- List card: badge `🌐 Public challenge` when OPEN + party_b zero (or
  `is_public`); B side shows "Waiting for a challenger…" instead of
  `B 0x0000…0000`. Short-address rendering must never show the zero address
  as if it were a person.
- Detail: accept box condition becomes
  `OPEN && !expired && (isB || (isPublic && !isA))`; guidance text for A
  becomes "share the case link — first to accept becomes B"; copy-link
  button already exists, reuse it as the share action. Hide "📋 B address"
  while B unseated.
- Filters: Awaiting already surfaces public challenges; optional extra
  "🌐 Public" filter chip if list grows. Mine filter needs no change
  (zero address never equals account).
- How-it-works copy: one bullet for public challenge + honest note that
  A's claim/evidence are public before B seats, so B argues with full
  knowledge (see risks).

## 4. Migration

- New contract deploy (same deployer/agent wallet, StudioNet gasless).
  Frontend `CONTRACT` constant points to the new address; README, explorer
  link, submission packs updated with new address.
- Old contract `0xC8eF…35a2` keeps its 2 settled cases readable forever;
  nothing to migrate (no OPEN cases with locked stake at audit time — verify
  again at deploy moment; if an OPEN case exists, let it finish/reclaim on
  the old contract and say so in UI/README, or delay cutover).
- Case numbering restarts at 0 on the new contract; old `?case=N` links
  would resolve to different cases. Acceptable on testnet, but note it in
  the release message; keep old contract linked in README as archive/proof.
- Portal packs: contract address + "public challenge" feature line updated
  before Beny submits; demo video unaffected (named flow still works).

## 5. Risks

- **A accepts own challenge via alt wallet.** Cannot be prevented on-chain
  (alt wallets are free). Impact is bounded: A can only cancel/wash their
  own challenge or manufacture a verdict against themselves — no third
  party loses funds. It does let A dodge a real challenger by self-seating
  first. Honest UI copy; same class as named-opponent collusion today.
- **Front-running accept.** A public challenge is a race by design; a bot
  can seat itself before the intended human. That is the feature working as
  specified ("first wallet becomes B"), but A must understand public ≠
  "whoever I share the link with". Named mode remains for a specific person.
- **B argues with full information.** A's claim+evidence are public before
  B stakes; B can craft a tailored counter, A cannot see B's hand first.
  Mitigated partly by A updating evidence until deadline (existing rule,
  both sides). Disclose in open-form copy so A chooses mode knowingly.
- **Spam challenges.** Each costs A a locked stake (min 0.001 GEN) until
  deadline/reclaim, which prices spam above zero; list pollution is a UI
  filter problem, not a funds problem. No rate limit proposed for v2.
- **Stake lock unchanged.** Public A who gets no challenger reclaims after
  deadline exactly like named mode; max lock is the chosen window (≤7d).
  No new lock path: once B seats, settle is permissionless, funds cannot
  strand.
- **Zero-address footguns.** Any code path comparing sender to party_b
  pre-accept must not treat zero as a party: `submit_evidence` is already
  safe (B branch requires READY); frontend `isB` is safe (account never
  zero). Audit any new code for the same property.
- **Reverted-accept value.** Second accepter's attached GEN on revert —
  verify on StudioNet in smoke test (§6), document result.

## 6. Test plan

Unit (extend `tests/test_tavern_judge.py`, mock judge):
1. Open public (zero opponent) → OPEN, party_b zero, is_public true.
2. Stranger accepts public → seated as B, READY, symmetric stake enforced
   (unequal stake still reverts).
3. A accepts own public challenge → reverts.
4. Second accept after seating → reverts; first B unchanged.
5. Named flow regression: wrong acceptor still reverts, named B accepts.
6. Public no-accept → reclaim after deadline refunds A; early reclaim
   reverts (existing tests, public variant).
7. B submit_evidence after seating works; stranger evidence reverts;
   A evidence update while public-OPEN works.
8. Settle public case A/B/SPLIT payouts identical to named (existing
   settle tests re-run against a publicly-seated case).

Live smoke (StudioNet, agent wallet + ephemeral B):
9. Deploy v2, open public challenge 1 GEN, accept from second wallet,
   settle, verdict + payout lands; record txs in BUILD-NOTES.
10. Race check: second accept attempt after seating reverts and attached
    GEN is not escrowed (balance before/after).
11. Frontend device test by Beny: toggle, badge, share link, accept as
    non-A wallet.

## 7. Minimal diff scope (summary)

| Layer | Change | Size |
|---|---|---|
| Contract | zero-sentinel in `open_case`, seat-first-caller branch in `accept_case`, optional `is_public` field + view | ~10 lines |
| Contract untouched | escrow, settle, prompt, consensus, reclaim, evidence, caps | 0 |
| Frontend | mode toggle, badge/waiting copy, accept-box condition, hide B-address pre-seat, how-it-works bullet | small, one file |
| Tests | 8 unit cases + live smoke incl. race/revert-value check | moderate |
| Ops | redeploy, CONTRACT constant, README/packs address update | small |

**Gate: audit only. Implementation starts on Beny's explicit go.**
