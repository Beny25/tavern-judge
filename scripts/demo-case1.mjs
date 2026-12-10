import { createClient, createAccount } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { TransactionStatus } from "genlayer-js/types";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const wallet = JSON.parse(readFileSync(`${homedir()}/.genlayer/agent-wallet.json`, "utf8"));
const pk = wallet.private_key.startsWith("0x") ? wallet.private_key : "0x" + wallet.private_key;
const accountB = createAccount(pk);
const client = createClient({ chain: studionet, account: accountB });
const read = createClient({ chain: studionet });
const contract = "0xC8eFc9b29438CE4574136447d5366CFd109435a2";
const GEN = 10n ** 18n;
console.log("B (agent):", accountB.address);

async function bal(addr) {
  const r = await fetch("https://studio.genlayer.com/api", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [addr, "latest"] }) });
  const j = await r.json(); return BigInt(j.result);
}
let c = await read.readContract({ address: contract, functionName: "get_case", args: [1n] });
console.log("case1 before:", JSON.stringify(c, (k,v)=>typeof v==="bigint"?v.toString():v));
console.log("B balance:", (await bal(accountB.address)).toString());

async function write(functionName, args, value = 0n) {
  const est = await client.estimateTransactionFeesForWrite({ address: contract, functionName, args, value });
  const hash = await client.writeContract({ address: contract, functionName, args, value, fees: { distribution: est.distribution, feeValue: est.feeValue } });
  const r = await client.waitForTransactionReceipt({ hash, status: TransactionStatus.ACCEPTED, retries: 80, interval: 3000 });
  console.log(functionName, "tx:", hash, "status:", r.statusName ?? r.status);
  return hash;
}

const acceptTx = await write("accept_case", [1n,
  "Saya belum menerima pembayaran apa pun.",
  "Saya belum menerima pembayaran apa pun, tidak ada dana masuk ke wallet saya."], GEN);
c = await read.readContract({ address: contract, functionName: "get_case", args: [1n] });
console.log("after accept:", JSON.stringify(c, (k,v)=>typeof v==="bigint"?v.toString():v));

const settleTx = await write("settle", [1n]);
c = await read.readContract({ address: contract, functionName: "get_case", args: [1n] });
console.log("after settle:", JSON.stringify(c, (k,v)=>typeof v==="bigint"?v.toString():v));
console.log("acceptTx", acceptTx, "settleTx", settleTx);

// wait finalization/payout ~2min polling balances
const A = "0x4ae70118dd2cb814404daaa064dab470b7f76542";
for (let i=0;i<12;i++){
  await new Promise(r=>setTimeout(r,15000));
  c = await read.readContract({ address: contract, functionName: "get_case", args: [1n] });
  console.log(`poll ${i+1} status=${c.status ?? c[3] ?? "?"} A=${await bal(A)} B=${await bal(accountB.address)} contract=${await bal(contract)}`);
  if ((await bal(contract)) === 0n) break;
}
console.log("final case:", JSON.stringify(c, (k,v)=>typeof v==="bigint"?v.toString():v));
console.log("DONE");
