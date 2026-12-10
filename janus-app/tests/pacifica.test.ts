import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import { ed25519 } from "@noble/curves/ed25519.js";
import { signingMessage, signRequest, toLots } from "../lib/server/pacifica";
import { pacificaLeg } from "../lib/server/hedge";

test("signing message matches Pacifica's documented example byte for byte", () => {
  const data = { symbol: "BTC", price: "100000", amount: "0.1", side: "bid", tif: "GTC", reduce_only: false, client_order_id: "12345678-1234-1234-1234-123456789abc" };
  assert.equal(
    signingMessage("create_order", data, 1748970123456, 5000),
    '{"data":{"amount":"0.1","client_order_id":"12345678-1234-1234-1234-123456789abc","price":"100000","reduce_only":false,"side":"bid","symbol":"BTC","tif":"GTC"},"expiry_window":5000,"timestamp":1748970123456,"type":"create_order"}',
  );
});

test("requests are signed by the agent key for the main account and verify", () => {
  const agent = Keypair.generate();
  const body = signRequest({ account: "MainWallet111", agent }, "create_market_order", { symbol: "SOL", amount: "1", side: "ask", slippage_percent: "0.5", reduce_only: false }, 1_700_000_000_000);
  assert.equal(body.account, "MainWallet111");
  assert.equal(body.agent_wallet, agent.publicKey.toBase58());
  assert.equal(body.symbol, "SOL");
  const msg = signingMessage("create_market_order", { symbol: "SOL", amount: "1", side: "ask", slippage_percent: "0.5", reduce_only: false }, 1_700_000_000_000, 30_000);
  assert.ok(ed25519.verify(bs58.decode(body.signature), new TextEncoder().encode(msg), agent.publicKey.toBytes()));
});

test("amounts round down to the lot size", () => {
  assert.equal(toLots(1.23456, "0.01"), "1.23");
  assert.equal(toLots(0.00987, "0.0001"), "0.0098");
  assert.equal(toLots(12.9, "1"), "12");
});

test("the Pacifica leg is a short when Pacifica pays and a long when it is the cheap side", () => {
  const v = (key: string) => ({ venue: { key } });
  assert.deepEqual(pacificaLeg({ short: { ...v("pacifica"), symbol: "SOL-PERP_USDC" }, long: null } as never), { symbol: "SOL", side: "ask" });
  assert.deepEqual(pacificaLeg({ short: { ...v("phoenix"), symbol: "NVDA" }, long: { ...v("pacifica"), symbol: "NVDA-PERP_USDC" } } as never), { symbol: "NVDA", side: "bid" });
  assert.equal(pacificaLeg({ short: { ...v("phoenix"), symbol: "BTC" }, long: { ...v("gmtrade"), symbol: "BTC" } } as never), null);
});
