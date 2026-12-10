# Tavern Judge 🏴‍☠️⚖️

**Settle it at the tavern.** A symmetric two-sided dispute escrow settled by a
GenLayer AI judge — built for the GenLayer Portal Builder track.

- **Live demo:** https://tavern-judge.vercel.app
- **Contract (StudioNet, chain 61999):** `0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486`
  ([explorer](https://explorer-studio.genlayer.com/address/0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486))
- **Frontend:** `app/` — Vite + React + TypeScript + `genlayer-js`, mobile-first
  Midnight Tavern charcoal/gold, masked bandit (Robin Hood) mascot.

## How it works

1. **Open** — Party A stakes GEN, writes a claim + evidence, and either names
   Party B or opens a 🌐 **public challenge** (no address needed).
2. **Accept** — Party B (the named opponent, or the first wallet to take a
   public challenge) stakes *exactly the same amount* and answers with a
   counter-claim. Symmetric stakes: no rich-side advantage. A public
   challenger sees A's evidence before staking.
3. **Judge** — anyone calls `settle()`. GenLayer validators each run the judge
   prompt independently; consensus compares only the verdict enum:
   **A**, **B**, or **SPLIT**.
4. **Payout** — winner takes both stakes; SPLIT refunds each side.
   **No platform fee. No admin** — nobody, including the deployer, can
   withdraw escrow outside these rules.
5. **Timeout** — if nobody accepts before the deadline, A reclaims the stake.

Anti-abuse: named opponent or public challenge (opener cannot accept own
challenge; first accept wins, later accepts revert without escrowing GEN),
stake bounds (0.001–100 GEN), response window
(1h–7d), text caps, evidence wrapped as untrusted tagged data in the judge
prompt (prompt-injection resistant), state flips before any transfer emit.

## Honest limits

- StudioNet is a **testnet**: GEN here has no real monetary value.
- The AI verdict is consensus of validator LLMs, **not a court** or legal
  arbitration.
- Claims/evidence are **public on-chain** — never put private data in them.
- "Payout dispatched" means the transfer was emitted; it lands after
  finalization. The UI labels this honestly.

## Run locally

```bash
cd app
npm install
npm run dev     # local dev
npm run build   # typecheck + production build
```

Deploy the frontend on Vercel with root directory `app/`
(framework preset: Vite, build `npm run build`, output `dist`).
No environment variables needed — contract address is a public constant.

Contract: `contracts/tavern_judge.py` (GenLayer Intelligent Contract, Python).
Logic tests: `tests/test_tavern_judge.py`. Smoke disputes on StudioNet:
v2 public challenge case #0, verdict A at 82% confidence. The v1 contract
`0xC8eFc9b29438CE4574136447d5366CFd109435a2` remains as archive/proof with
its 2 settled cases (see `BUILD-NOTES.md`).

## Identity

Built by Bandit — [GitHub](https://github.com/Beny25) ·
[X (Twitter)](https://x.com/Alidepok1)
