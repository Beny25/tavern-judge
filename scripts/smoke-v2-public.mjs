// Deploy TavernJudge v2 (public challenge) to StudioNet + smoke test.
// A = agent wallet opens a PUBLIC challenge; ephemeral B accepts (seated);
// ephemeral C second-accept must revert without escrowing its GEN; settle.
import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus } from "genlayer-js/types";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const wallet = JSON.parse(readFileSync(`${homedir()}/.genlayer/agent-wallet.json`, "utf8"));
const pk = wallet.private_key.startsWith("0x") ? wallet.private_key : "0x" + wallet.private_key;
const accountA = createAccount(pk);
const accountB = createAccount(); // ephemeral challenger
const accountC = createAccount(); // ephemeral latecomer (race check)
const clientA = createClient({ chain: studionet, account: accountA });
const clientB = createClient({ chain: studionet, account: accountB });
const clientC = createClient({ chain: studionet, account: accountC });
const read = createClient({ chain: studionet });
const ZERO = "0x0000000000000000000000000000000000000000";
const GEN = 10n ** 18n;
console.log("A (agent):", accountA.address);
console.log("B (ephemeral):", accountB.address);
console.log("C (ephemeral):", accountC.address);

async function rpc(method, params) {
  const res = await fetch("https://studio.genlayer.com/api", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return res.json();
}
async function fund(address, amount) {
  const j = await rpc("sim_fundAccount", [address, amount]);
  console.log("fund", address, JSON.stringify(j).slice(0, 160));
}
async function bal(address) {
  const j = await rpc("eth_getBalance", [address, "latest"]);
  return BigInt(j.result);
}
await fund(accountA.address, Number(10n * GEN));
await fund(accountB.address, Number(10n * GEN));
await fund(accountC.address, Number(10n * GEN));

const code = readFileSync(new URL("../contracts/tavern_judge.py", import.meta.url), "utf8");
const deployFees = await clientA.estimateTransactionFees();
const deployHash = await clientA.deployContract({ code, args: [], fees: { distribution: deployFees.distribution, feeValue: deployFees.feeValue } });
console.log("deploy tx:", deployHash);
const deployReceipt = await clientA.waitForTransactionReceipt({ hash: deployHash, status: TransactionStatus.ACCEPTED, retries: 60, interval: 3000 });
const contract = deployReceipt.txDataDecoded?.contractAddress ?? deployReceipt.data?.contract_address;
console.log("contract v2:", contract);
if (!contract) { console.log(JSON.stringify(deployReceipt).slice(0, 1500)); process.exit(1); }

async function write(client, functionName, args, value = 0n) {
  const est = await client.estimateTransactionFeesForWrite({ address: contract, functionName, args, value });
  const hash = await client.writeContract({ address: contract, functionName, args, value, fees: { distribution: est.distribution, feeValue: est.feeValue } });
  const r = await client.waitForTransactionReceipt({ hash, status: TransactionStatus.ACCEPTED, retries: 60, interval: 3000 });
  console.log(functionName, "tx:", hash, "status:", r.statusName ?? r.status);
  return { hash, receipt: r };
}
const show = (label, c) => console.log(label, JSON.stringify(c, (k, v) => typeof v === "bigint" ? v.toString() : v));

// A opens PUBLIC challenge (zero-address opponent)
const open = await write(clientA, "open_case", [
  ZERO,
  "Public challenge: who paid for the tavern round?",
  "I paid 1 GEN for both drinks. Any challenger who says otherwise, stake and prove it.",
  "Bar tab receipt #43 shows my wallet paid the full round at 21:03.",
  3600n,
], GEN);
let c = await read.readContract({ address: contract, functionName: "get_case", args: [0n] });
show("after public open:", c);
if (!(c.is_public === true && String(c.party_b).toLowerCase() === ZERO && c.status === "OPEN")) throw new Error("public open state wrong");

// A cannot accept own challenge (expect failure; record only)
let selfAccept = "not-attempted";
try {
  const r = await write(clientA, "accept_case", [0n, "me", "me"], GEN);
  selfAccept = `tx ${r.hash} status ${r.receipt.statusName ?? r.receipt.status}`;
} catch (e) { selfAccept = `error: ${e.message?.slice(0, 200)}`; }
console.log("self-accept attempt:", selfAccept);
c = await read.readContract({ address: contract, functionName: "get_case", args: [0n] });
if (c.status !== "OPEN") throw new Error("self-accept changed state!");

// B accepts -> seated as party_b
const accept = await write(clientB, "accept_case", [
  0n,
  "I already repaid in cash at the table.",
  "No receipt, but the bartender saw me hand over coins.",
], GEN);
c = await read.readContract({ address: contract, functionName: "get_case", args: [0n] });
show("after B accept:", c);
if (!(c.status === "READY" && String(c.party_b).toLowerCase() === accountB.address.toLowerCase())) throw new Error("B not seated");

// Race: C second accept must fail and NOT escrow its 1 GEN
const cBefore = await bal(accountC.address);
let race = "not-attempted";
try {
  const r = await write(clientC, "accept_case", [0n, "too late", "x"], GEN);
  race = `tx ${r.hash} status ${r.receipt.statusName ?? r.receipt.status} result ${JSON.stringify(r.receipt.txDataDecoded ?? r.receipt.data ?? "").slice(0, 300)}`;
} catch (e) { race = `error: ${e.message?.slice(0, 300)}`; }
await new Promise(r => setTimeout(r, 5000));
const cAfter = await bal(accountC.address);
console.log("race second-accept:", race);
console.log("C balance before/after:", cBefore.toString(), cAfter.toString(), "delta:", (cAfter - cBefore).toString());
c = await read.readContract({ address: contract, functionName: "get_case", args: [0n] });
if (String(c.party_b).toLowerCase() !== accountB.address.toLowerCase()) throw new Error("race changed party_b!");
const raceEscrowed = cBefore - cAfter >= GEN / 2n;
console.log("race GEN escrowed?", raceEscrowed);

// Settle (permissionless, by C the latecomer)
const settle = await write(clientC, "settle", [0n]);
c = await read.readContract({ address: contract, functionName: "get_case", args: [0n] });
show("after settle:", c);

// Poll payout finalization
const aBefore = await bal(accountA.address), bBefore = await bal(accountB.address);
for (let i = 0; i < 12; i++) {
  const cb = await bal(contract);
  console.log(`poll ${i + 1} contract=${cb} A=${await bal(accountA.address)} B=${await bal(accountB.address)}`);
  if (cb === 0n) break;
  await new Promise(r => setTimeout(r, 15000));
}
const out = {
  contract, deployHash, openTx: open.hash, acceptTx: accept.hash, settleTx: settle.hash,
  partyA: accountA.address, partyB: accountB.address, latecomerC: accountC.address,
  selfAccept, race, raceBalanceBefore: cBefore.toString(), raceBalanceAfter: cAfter.toString(),
  raceEscrowed, finalCase: c,
  balances: { aBeforePayoutPoll: aBefore.toString(), bBeforePayoutPoll: bBefore.toString(), contractFinal: (await bal(contract)).toString() },
};
writeFileSync(new URL("../smoke-v2-result.json", import.meta.url), JSON.stringify(out, (k, v) => typeof v === "bigint" ? v.toString() : v, 2));
console.log("SMOKE V2 DONE", contract);
