// Deploy TavernJudge to StudioNet + full dispute smoke test.
// Agent wallet key read from ~/.genlayer/agent-wallet.json, never printed.
import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus } from "genlayer-js/types";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";

const wallet = JSON.parse(readFileSync(`${homedir()}/.genlayer/agent-wallet.json`, "utf8"));
const pk = wallet.private_key.startsWith("0x") ? wallet.private_key : "0x" + wallet.private_key;
const accountA = createAccount(pk);
const accountB = createAccount(); // ephemeral testnet-only opponent
const clientA = createClient({ chain: studionet, account: accountA });
const clientB = createClient({ chain: studionet, account: accountB });
const read = createClient({ chain: studionet });
console.log("A (agent):", accountA.address);
console.log("B (ephemeral):", accountB.address);

async function fund(address, amount) {
  const res = await fetch("https://studio.genlayer.com/api", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sim_fundAccount", params: [address, amount] }),
  });
  console.log("fund", address, amount, JSON.stringify(await res.json()).slice(0, 200));
}
const GEN = 10n ** 18n;
await fund(accountA.address, Number(10n * GEN));
await fund(accountB.address, Number(10n * GEN));

const code = readFileSync(new URL("../contracts/tavern_judge.py", import.meta.url), "utf8");
const deployFees = await clientA.estimateTransactionFees();
console.log("deploy feeValue:", deployFees.feeValue.toString());
const deployHash = await clientA.deployContract({ code, args: [], fees: { distribution: deployFees.distribution, feeValue: deployFees.feeValue } });
console.log("deploy tx:", deployHash);
const deployReceipt = await clientA.waitForTransactionReceipt({ hash: deployHash, status: TransactionStatus.ACCEPTED, retries: 60, interval: 3000 });
const contract = deployReceipt.txDataDecoded?.contractAddress ?? deployReceipt.data?.contract_address;
console.log("contract:", contract);
if (!contract) { console.log(JSON.stringify(deployReceipt).slice(0, 1500)); process.exit(1); }

async function write(client, functionName, args, value = 0n) {
  const est = await client.estimateTransactionFeesForWrite({ address: contract, functionName, args, value });
  const hash = await client.writeContract({ address: contract, functionName, args, value, fees: { distribution: est.distribution, feeValue: est.feeValue } });
  const r = await client.waitForTransactionReceipt({ hash, status: TransactionStatus.ACCEPTED, retries: 60, interval: 3000 });
  console.log(functionName, "tx:", hash, "status:", r.statusName ?? r.status);
  return hash;
}

const openTx = await write(clientA, "open_case", [
  accountB.address,
  "Demo dispute: who paid for the tavern round?",
  "I paid 1 GEN for both drinks and B promised to repay half.",
  "Bar tab receipt #42 shows my wallet paid the full round at 21:03.",
  3600n,
], GEN);
const acceptTx = await write(clientB, "accept_case", [
  0n,
  "I already repaid in cash at the table.",
  "No receipt, but the bartender saw me hand over coins.",
], GEN);
let c = await read.readContract({ address: contract, functionName: "get_case", args: [0n] });
console.log("after accept:", JSON.stringify(c));
const settleTx = await write(clientA, "settle", [0n]);
c = await read.readContract({ address: contract, functionName: "get_case", args: [0n] });
console.log("after settle:", JSON.stringify(c));

const out = { contract, deployHash, openTx, acceptTx, settleTx, partyA: accountA.address, partyB: accountB.address, finalCase: c };
writeFileSync(new URL("../smoke-result.json", import.meta.url), JSON.stringify(out, (k, v) => typeof v === "bigint" ? v.toString() : v, 2));
console.log("SMOKE DONE");
