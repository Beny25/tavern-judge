# Tavern Judge — Build Notes

## Stage 2 (10 Dec 2026) — contract + deploy + smoke ✅
- Contract: `contracts/tavern_judge.py` — symmetric stakes, named opponent,
  AI judge A/B/SPLIT (consensus on winner enum only), no fee, no admin,
  deadline refund, anti-injection tagged evidence, caps title 120/claim
  1000/evidence 2000, stake 0.001–100 GEN, window 1h–7d.
- Logic tests: `tests/test_tavern_judge.py` (stubbed genlayer, mock judge)
  — ALL TESTS PASS (open/accept/settle A, SPLIT refunds, unequal stake,
  self-opponent, dust, wrong acceptor, early/late reclaim, double settle,
  verdict normalization, tag neutralization).
- Deployed StudioNet (chain 61999) from agent wallet
  0x9C65369Ad7B74734511B5Ec8474E35a03C7e1c3D via genlayer-js
  (fees via estimateTransactionFees — required on this chain now).
  - Contract: **0xC8eFc9b29438CE4574136447d5366CFd109435a2**
  - Deploy tx: 0x25d3a4be99ae4f85977137d96c1c4fdd0e9ddd041c806119af27e04b34479d9c
  - Explorer: https://explorer-studio.genlayer.com/tx/0x25d3a4be99ae4f85977137d96c1c4fdd0e9ddd041c806119af27e04b34479d9c
- Smoke dispute (case 0, 1 GEN each side, B ephemeral testnet wallet
  0x59A04ce0B169A8fAF773E304cD95fAd742790E0f, funded via sim_fundAccount):
  - open_case tx: 0xad27e1028174614bc7ec52be64ffdc6fcfbf482246b1248f57fb8b10aac54968
  - accept_case tx: 0x7707261ca40c5696b1ff7858d7555cb710bfe0c4b8b30222ffc7650df26edf36
  - settle tx: 0x66289ee05a6927da6d721025683f1677cc92fb4d288169e8a382b5c4915367d6
  - Verdict: **A, confidence 75** — receipt beat anecdote (reasoning stored
    on-chain). Status SETTLED / PAYOUT_DISPATCHED at acceptance; payout
    landed after finalization (~90s later): A balance +2 GEN, contract 0.
    Honest label confirmed necessary: dispatched ≠ paid until finalized.
- Raw result: `smoke-result.json`. Script: `scripts/smoke.mjs`
  (NODE_USE_ENV_PROXY=1 needed on VM for node fetch; SDK calls worked).
- Note: waitForTransactionReceipt({status}) deprecated → use
  waitUntil: 'decided'/'finalized' in frontend stage.

## Next (Stage 3, awaiting gate)
Frontend mobile-first + Vercel + wallet flow (chain 61999 add/switch),
footer GitHub + X. Then repo public + demo video + Portal Projects pack.

## Stage 3 (10 Dec 2026) — frontend ✅
- `app/` Vite+React+TS, genlayer-js 2.2.0, Midnight Tavern charcoal/gold,
  masked bandit mascot, mobile bottom nav. Cases list (filters All/Mine/
  Awaiting/Ready/Settled, LKG localStorage cache + honest stale note),
  open case form, case detail sheet (both sides, accept with exact stake,
  settle permissionless, evidence update, timeout reclaim), verdict card
  with reasoning + confidence + honest payout-dispatched label, testnet
  disclaimer, footer GitHub + X (Twitter) + contract explorer.
- Wallet: injected provider, switch/add chain 61999, fee estimate before
  write, waitUntil 'decided'. Build clean (tsc+vite; bundle warning only).
- Live read verified from VM node: case_count 1, case #0 SETTLED A 75%.
  Headless screenshots seeded with real case #0 (VM browser has no
  internet; honest error state also verified): screenshots/.
- Repo public: https://github.com/Beny25/tavern-judge (commit 6434bee).
  Vercel: Beny imports repo, root directory `app/`, Vite preset, no env vars.
- Next: Beny Vercel deploy + device wallet test, demo video, Portal pack.

## Stage 4 (10 Dec 2026) — live + faucet ✅
- Live: https://tavern-judge.vercel.app (Beny deployed, root `app/`).
- Demo video + SUBMISSION-PACKS.md (Projects + Intelligent Contracts
  primitive framing) prepared; Portal submission is Beny's step.
- GEN faucet bar under header (Beny request): balance display, low-balance
  prompt (<1 GEN), "💧 Get 10 test GEN" in-app claim via sim_fundAccount
  (same RPC the Studio 💧 button calls; verified live +10 GEN, CORS *),
  "Studio faucet ↗" link to https://studio.genlayer.com new tab, caption
  "Testnet GEN only — no real monetary value". NOTE: testnet-faucet.
  genlayer.foundation is Bradbury/Clarke (chain 4221), NOT StudioNet —
  StudioNet faucet is built-in Studio 💧 (docs.genlayer.com/developers/
  networks). Build clean; screenshot screenshots/tavern-judge-faucet-mobile.png.
- BUGFIX open-case no wallet popup (Beny live test): CHAIN_HEX was
  0xf23f (62015) instead of 0xf22f (61999) — wallet added/switched to
  wrong chain, SDK tx chainId mismatch, popup never appeared, error
  notice off-screen. Fixed hex, write() now ensures chain before every
  tx, step notices (switch/estimate/wallet popup), 20s fee-estimate
  timeout with fallback preset, notice fixed above bottom nav.
  Node-verified estimate 1.6s + SDK tx params chainId 0xf22f.
- UI↔contract completeness audit (Beny request): all 5 writes wired
  (open/accept/submit_evidence/reclaim_timeout/settle); views
  get_case_count+get_cases used, get_case was NOT — detail showed stale
  list data. Fixed: get_case refresh on detail open, ?case=N deep link +
  Copy case link / A / B address buttons, load-older pagination beyond
  latest 50, separate accept vs update-evidence state (was shared),
  non-B waiting guidance, self-opponent validation, balance refresh
  after writes, Mine-filter connect hint, wallet button copies address.

## Public Challenge v2 (10 Dec 2026) ✅
- Beny approved after READ-ONLY audit (PUBLIC-CHALLENGE-AUDIT.md): A opens
  without opponent address; first non-A wallet to accept becomes B;
  escrow/settle/timeout/payout unchanged.
- Contract v2: zero-address opponent sentinel + `is_public` field;
  accept seats first caller as B; opener self-accept reverts; named path
  unchanged. Tests extended (public open/seat/self-accept/second-accept/
  evidence/reclaim/settle) — ALL TESTS PASS.
- Old contract checked pre-cutover: 2 cases, both SETTLED, no locked stake.
- Deployed StudioNet: **0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486**
  deploy tx 0x95f01c0cc97f783aaadb9a44fb5474fea3ff5c92e5722decf0f635c1a74a02c3
- Smoke (scripts/smoke-v2-public.mjs, smoke-v2-result.json): public open
  1 GEN (tx 0xced119bb…), self-accept execution failed, ephemeral B
  accepted/seated (tx 0x53093a82…), race second-accept by C reverted with
  C balance delta 0 (GEN NOT escrowed), settle by C (tx 0x148be146…)
  verdict **A, confidence 82**, payout landed (contract 0, A +2 GEN).
- Frontend: Named/Public toggle, 🌐 badge + "Waiting for a challenger",
  accept box for non-A on public cases, share copy-link, honest copy
  (evidence public before B stakes), CONTRACT -> v2, cache key v2.
  Old v1 contract = archive/proof (2 settled cases).

## Casual mode v3 + tutorial + music (10 Dec 2026) ✅
- Beny approved: three modes (Casual free practice / Public challenge /
  Direct challenge), in-app tutorial, multilingual claims, synthesized
  spooky-tavern background music. Commit directly per Beny.
- Contract v3: `open_casual_case` separate no-stake path (`is_casual`,
  stake 0, `NO_PAYOUT_CASUAL`, casual expiry `EXPIRED`, 5-min per-wallet
  cooldown anti-spam, same text caps); staked escrow/settle/payout
  unchanged (shared `_open`); judge prompt asks reasoning in the claims'
  language. Tests extended (casual open/accept/settle zero payments,
  stake-on-casual rejection, cooldown, named casual, expiry) — ALL PASS.
- v2 checked pre-cutover: 1 case, SETTLED, no locked stake.
- Deployed StudioNet: **0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9**
  deploy tx 0xc4ac908276ebc7801c1dec9afbb0225b4c060f1fcca8c804864397a0b83fd50c
- Smoke (scripts/smoke-v3-casual.mjs, smoke-v3-result.json): casual
  public case #0 in Indonesian, zero stake, verdict **A, 70%**,
  Indonesian reasoning, contract balance stayed 0; staked public case
  #1 regression, 1 GEN each, verdict **SPLIT, 86%**, refunds landed
  (contract back to 0).
- Frontend: mode picker (Casual/Public/Direct), tutorial section with
  4 steps + mode cards, multilingual hint in form + How, casual badges/
  copy everywhere, WebAudio tavern music toggle (midi-style plucked
  D-minor loop + bass drone, gain 0.045, starts only on tap, mute
  toggle), CONTRACT -> v3, cache key v3. Build clean; mobile screenshot
  screenshots/tavern-judge-casual-tutorial-mobile.png (local RPC error
  banner only — VM headless has no internet).
- README rewritten fully (modes table, multilingual, music, faucet,
  proof); SUBMISSION-PACKS updated to v3 + casual/tutorial/music.
