# Tavern Judge ⚖️🍻

**Two sides. One AI judge. Fair rules for everyone.**

Settle your dispute at the tavern.

![Tavern Judge — Casual, Public and Direct modes at the tavern](docs/screenshot.png)

## Overview

Tavern Judge is a decentralized dispute game built on GenLayer. In staked
modes, both sides tell their story and stake exactly the same amount of
GEN. Casual mode lets anyone practice without locking funds. Either way,
GenLayer validators independently evaluate the evidence and reach a
verdict: A, B, or SPLIT.

No platform fees. No admin withdrawal. Just a tavern where both sides get heard.

Try it: https://tavern-judge.vercel.app · Demo video: https://youtu.be/ch_cfqSjLg0

StudioNet testnet only. Test GEN has no real monetary value.

Built for the GenLayer Portal Builder track. Masked-bandit Robin Hood
rules: fair for ordinary people, and the tavern takes nothing.

- **Main contract (v3, StudioNet, chain 61999):**
  [`0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9`](https://explorer-studio.genlayer.com/address/0xC36C71F726D45a9edd08B45aE1174f2b7D07c8a9)
  — this is the current contract the app uses; v1/v2 below are historical
  proof archives only.
- **Frontend:** `app/` — Vite + React + TypeScript + `genlayer-js`,
  mobile-first Midnight Tavern charcoal/gold.

## Three modes

| Mode | Stake | Opponent | Payout |
|---|---|---|---|
| 🍻 **Casual dispute** | none — free practice | named wallet or public table | none; the verdict is the prize |
| 🌐 **Public challenge** | symmetric GEN | first wallet to match the stake becomes Party B | winner takes both stakes |
| 🎯 **Direct challenge** | symmetric GEN | one named wallet | winner takes both stakes |

Casual mode is a **separate no-stake path** (`open_casual_case`): it never
touches escrow, so it cannot disturb the staked rules. It is rate-limited
(one casual case per wallet every 5 minutes) with the same text caps.

## How it works

1. **Tutorial first** — a compact 5-step tour carousel (welcome → connect +
   faucet → pick a mode → tell your story in any language → judge decides)
   with a "Don't show again" checkbox; unchecked, it shows on every open,
   and it can always be replayed from the tour bar or the How section.
   Connect works on desktop (injected wallet) and in mobile browsers via
   WalletConnect.
2. **Open** — Party A writes a claim + evidence and picks a mode. Staked
   modes lock GEN in the contract; casual locks nothing.
3. **Accept** — Party B (named opponent, or first wallet to take a public
   table) answers with a counter-claim. In staked modes B must match the
   stake *exactly* — symmetric, no rich-side advantage. A public challenger
   sees A's evidence before answering.
4. **Judge** — anyone calls `settle()`. GenLayer validators each run the
   judge prompt independently; consensus compares only the verdict enum:
   **A**, **B**, or **SPLIT**. Reasoning is stored on-chain.
5. **Payout** — staked winner takes both stakes; SPLIT refunds each side;
   casual cases pay nothing (`NO_PAYOUT_CASUAL`). **No platform fee. No
   admin** — nobody, including the deployer, can withdraw escrow outside
   these rules.
6. **Timeout** — if nobody accepts before the deadline, A reclaims the stake
   (casual cases simply expire).

## 🌍 Multilingual

Claims and evidence can be written in **any language** — English, Bahasa
Indonesia, anything. The judge prompt asks for reasoning in the language of
the claims. Proven live: casual case #0 on v3 was argued in Indonesian and
settled **A at 70% confidence with Indonesian reasoning**, zero GEN moved.

## 🎵 Tavern music

Optional spooky-but-cozy background music, synthesized in the browser with
WebAudio (midi-style plucked minor melody + low drone, no audio files).
It starts **only after you tap the 🎵 icon in the top bar** (autoplay-safe),
plays at low volume, and the same button mutes it.

## Faucet

Tap the **💧 icon in the top bar**: **Get 10 test GEN** calls the same
StudioNet `sim_fundAccount` RPC as the Studio 💧 faucet, or open the
official Studio faucet in a new tab.
Testnet GEN only — no real monetary value. (The
testnet-faucet.genlayer.foundation site is for Bradbury/Clarke, not
StudioNet.)

## Anti-abuse & honesty

- Opener cannot accept their own challenge; first accept wins, later
  accepts revert without escrowing GEN (proven on-chain).
- Stake bounds 0.001–100 GEN, response window 1h–7d, text caps
  (title 120 / claim 1,000 / evidence 2,000 chars).
- Evidence is wrapped as untrusted tagged data in the judge prompt
  (prompt-injection resistant, never proven impossible).
- State flips before any transfer emit; settle is idempotent.
- "Payout dispatched" means the transfer was emitted; it lands after
  finalization. The UI labels this honestly.
- Case list keeps a last-known-good cache with an honest stale note when
  RPC fails — never a fake-empty list.

## Honest limits

- StudioNet is a **testnet**: GEN here has no real monetary value.
- The AI verdict is consensus of validator LLMs, **not a court** or legal
  arbitration.
- Claims/evidence are **public on-chain** — never put private data in them.
- Anyone can accept a public challenge, including bots; use Direct mode
  for a specific person. Alt-wallet self-accept cannot be prevented
  on-chain (impact is bounded to washing your own challenge).

## Proof it works (StudioNet)

- **v3 casual case #0** — Indonesian casual dispute, zero stake both sides,
  verdict **A, 70%**, Indonesian reasoning, contract balance stayed 0.
- **v3 staked case #1** — public challenge, 1 GEN each side, verdict
  **SPLIT, 86%**, both stakes refunded after finalization.
- **v2 (archive)** `0xF19aCfB5B11E4f8d370d0aff58C42a45743F2486` — public
  challenge case #0, verdict A at 82%; late accept reverted with zero GEN
  escrowed. Historical proof only; superseded by v3 above.
- **v1 (archive)** `0xC8eFc9b29438CE4574136447d5366CFd109435a2` — 2 settled
  cases. Historical proof only; superseded by v3 above.
  See `BUILD-NOTES.md` for tx hashes.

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

Contract: `contracts/tavern_judge.py` (GenLayer Intelligent Contract,
Python). Logic tests: `python3 tests/test_tavern_judge.py`.
Smoke scripts: `scripts/smoke-v3-casual.mjs` (deploy + casual + staked),
`scripts/smoke-v2-public.mjs`, `scripts/smoke.mjs`.

## Identity

Built by Bandit — [GitHub](https://github.com/Beny25) ·
[X (Twitter)](https://x.com/Alidepok1)
