/** What kind of underlying a perp tracks. Solana perp DEXes list crypto, tokenized stocks, FX and commodities. */
export type AssetKind = "crypto" | "stock" | "index" | "fx" | "commodity";

const FX = /^(EUR|GBP|AUD|NZD|JPY|CHF|CAD|MXN|CNH|KRW|SGD|HKD)$|^(USD[A-Z]{3}|[A-Z]{3}USD)$/;
const COMMODITY = /^(XAU|XAG|XPT|XPD|XCU|GOLD|SILVER|COPPER|WTI|CL|BZ|BRENT|NATGAS|NG|UKOIL|USOIL)$/;
const INDEX = /^(SP500|US500|SPX|SPY|QQQ|NDX|NAS100|US100|DJI|US30|TLT|IWM|VIX)$/;

/** Best-effort class from the ticker when CoinGecko has no coin for it. */
export function kindOf(asset: string, hasCoin: boolean): AssetKind {
  if (FX.test(asset)) return "fx";
  if (COMMODITY.test(asset)) return "commodity";
  if (INDEX.test(asset)) return "index";
  return hasCoin ? "crypto" : "stock";
}

export const KIND_LABEL: Record<AssetKind, string> = { crypto: "Crypto", stock: "Stock", index: "Index", fx: "Currency", commodity: "Commodity" };
