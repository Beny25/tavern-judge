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
