// Deploy TavernJudge v3 (casual mode) to StudioNet + smoke test.
// Case 0: CASUAL public challenge in Indonesian, zero stake both sides,
// settle -> verdict, NO payout, contract balance stays 0.
// Case 1: staked public regression (refactored _open path), 1 GEN each.
import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus } from "genlayer-js/types";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const wallet = JSON.parse(readFileSync(`${homedir()}/.genlayer/agent-wallet.json`, "utf8"));
const pk = wallet.private_key.startsWith("0x") ? wallet.private_key : "0x" + wallet.private_key;
const accountA = createAccount(pk);
const accountB = createAccount();
const clientA = createClient({ chain: studionet, account: accountA });
const clientB = createClient({ chain: studionet, account: accountB });
const read = createClient({ chain: studionet });
const ZERO = "0x0000000000000000000000000000000000000000";
const GEN = 10n ** 18n;
console.log("A (agent):", accountA.address);
console.log("B (ephemeral):", accountB.address);

async function rpc(method, params) {
  const res = await fetch("https://studio.genlayer.com/api", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return res.json();
}
const fund = async (a) => console.log("fund", a, JSON.stringify(await rpc("sim_fundAccount", [a, Number(10n * GEN)])).slice(0, 120));
const bal = async (a) => BigInt((await rpc("eth_getBalance", [a, "latest"])).result);
await fund(accountA.address); await fund(accountB.address);

const code = readFileSync(new URL("../contracts/tavern_judge.py", import.meta.url), "utf8");
const deployFees = await clientA.estimateTransactionFees();
const deployHash = await clientA.deployContract({ code, args: [], fees: { distribution: deployFees.distribution, feeValue: deployFees.feeValue } });
console.log("deploy tx:", deployHash);
const deployReceipt = await clientA.waitForTransactionReceipt({ hash: deployHash, status: TransactionStatus.ACCEPTED, retries: 60, interval: 3000 });
const contract = deployReceipt.txDataDecoded?.contractAddress ?? deployReceipt.data?.contract_address;
console.log("contract v3:", contract);
if (!contract) { console.log(JSON.stringify(deployReceipt).slice(0, 1500)); process.exit(1); }

async function write(client, functionName, args, value = 0n) {
  const est = await client.estimateTransactionFeesForWrite({ address: contract, functionName, args, value });
  const hash = await client.writeContract({ address: contract, functionName, args, value, fees: { distribution: est.distribution, feeValue: est.feeValue } });
  const r = await client.waitForTransactionReceipt({ hash, status: TransactionStatus.ACCEPTED, retries: 60, interval: 3000 });
  console.log(functionName, "tx:", hash, "status:", r.statusName ?? r.status);
  return { hash, receipt: r };
}
const getCase = (id) => read.readContract({ address: contract, functionName: "get_case", args: [BigInt(id)] });
const show = (label, c) => console.log(label, JSON.stringify(c, (k, v) => typeof v === "bigint" ? v.toString() : v));

// --- Case 0: casual public, Indonesian, zero stake ---
const openCasual = await write(clientA, "open_casual_case", [
  ZERO,
  "Latihan: siapa yang benar soal struk?",
  "Saya sudah membayar kemarin dan ada struk transaksinya.",
  "Struk menunjukkan pembayaran berhasil ke alamat lawan.",
  3600n,
]);
let c = await getCase(0);
show("after casual open:", c);
if (!(c.is_casual === true && c.is_public === true && String(c.stake) === "0" && c.status === "OPEN")) throw new Error("casual open state wrong");
if ((await bal(contract)) !== 0n) throw new Error("casual escrowed GEN!");

const acceptCasual = await write(clientB, "accept_case", [
  0n,
  "Saya belum menerima pembayaran apa pun.",
  "Tidak ada dana masuk ke wallet saya, tidak ada bukti lain.",
]);
c = await getCase(0);
show("after casual accept:", c);
if (!(c.status === "READY" && String(c.party_b).toLowerCase() === accountB.address.toLowerCase())) throw new Error("casual B not seated");

const settleCasual = await write(clientB, "settle", [0n]);
c = await getCase(0);
show("after casual settle:", c);
if (!(c.status === "SETTLED" && c.payout_status === "NO_PAYOUT_CASUAL")) throw new Error("casual settle state wrong");
await new Promise(r => setTimeout(r, 5000));
const contractBalAfterCasual = await bal(contract);
console.log("contract balance after casual settle:", contractBalAfterCasual.toString());
if (contractBalAfterCasual !== 0n) throw new Error("casual payout moved GEN!");
const casualCase = c;

// --- Case 1: staked public regression ---
const openStaked = await write(clientA, "open_case", [
  ZERO,
  "Public challenge: who paid for the tavern round?",
  "I paid 1 GEN for both drinks. Any challenger, stake and prove otherwise.",
  "Bar tab receipt #43 shows my wallet paid the full round at 21:03.",
  3600n,
], GEN);
const acceptStaked = await write(clientB, "accept_case", [
  1n, "I already repaid in cash at the table.", "The bartender saw me hand over coins.",
], GEN);
const settleStaked = await write(clientA, "settle", [1n]);
c = await getCase(1);
show("after staked settle:", c);
for (let i = 0; i < 12; i++) {
  const cb = await bal(contract);
  console.log(`payout poll ${i + 1} contract=${cb}`);
  if (cb === 0n) break;
  await new Promise(r => setTimeout(r, 15000));
}
const out = {
  contract, deployHash,
  casual: { openTx: openCasual.hash, acceptTx: acceptCasual.hash, settleTx: settleCasual.hash, finalCase: casualCase, contractBalanceAfter: contractBalAfterCasual.toString() },
  staked: { openTx: openStaked.hash, acceptTx: acceptStaked.hash, settleTx: settleStaked.hash, finalCase: c },
  partyA: accountA.address, partyB: accountB.address,
  contractFinalBalance: (await bal(contract)).toString(),
};
writeFileSync(new URL("../smoke-v3-result.json", import.meta.url), JSON.stringify(out, (k, v) => typeof v === "bigint" ? v.toString() : v, 2));
console.log("SMOKE V3 DONE", contract);
