# Tavern Judge 🏴‍☠️⚖️

**Settle it at the tavern.** A symmetric two-sided dispute escrow settled by a
GenLayer AI judge — built for the GenLayer Portal Builder track.

- **Live demo:** https://tavern-judge.vercel.app
- **Contract (StudioNet, chain 61999):** `0xC8eFc9b29438CE4574136447d5366CFd109435a2`
  ([explorer](https://explorer-studio.genlayer.com/address/0xC8eFc9b29438CE4574136447d5366CFd109435a2))
- **Frontend:** `app/` — Vite + React + TypeScript + `genlayer-js`, mobile-first
  Midnight Tavern charcoal/gold, masked bandit (Robin Hood) mascot.

## How it works

1. **Open** — Party A stakes GEN, names Party B, writes a claim + evidence.
2. **Accept** — Party B stakes *exactly the same amount* and answers with a
   counter-claim. Symmetric stakes: no rich-side advantage.
3. **Judge** — anyone calls `settle()`. GenLayer validators each run the judge
   prompt independently; consensus compares only the verdict enum:
   **A**, **B**, or **SPLIT**.
4. **Payout** — winner takes both stakes; SPLIT refunds each side.
   **No platform fee. No admin** — nobody, including the deployer, can
   withdraw escrow outside these rules.
5. **Timeout** — if B never accepts before the deadline, A reclaims the stake.

Anti-abuse: named opponent, stake bounds (0.001–100 GEN), response window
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
Logic tests: `tests/test_tavern_judge.py`. Smoke dispute on StudioNet:
case #0, verdict A at 75% confidence (see `BUILD-NOTES.md`).

## Identity

Built by Bandit — [GitHub](https://github.com/Beny25) ·
[X (Twitter)](https://x.com/Alidepok1)
