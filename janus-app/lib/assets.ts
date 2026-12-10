/** What kind of underlying a perp tracks. Solana perp DEXes list crypto, tokenized stocks, FX and commodities. */
export type AssetKind = "crypto" | "stock" | "index" | "fx" | "commodity";

const FX = /^(EUR|GBP|AUD|NZD|JPY|CHF|CAD|MXN|CNH|KRW|SGD|HKD)$|^(USD[A-Z]{3}|[A-Z]{3}USD)$/;
const COMMODITY = /^(XAU|XAG|XPT|XPD|XCU|GOLD|SILVER|COPPER|PLATINUM|PALLADIUM|WTI|WTIOIL|CL|BZ|BRENT|NATGAS|NG|UKOIL|USOIL)$/;
const INDEX = /^(SP500|US500|SPX|SPY|QQQ|NDX|NAS100|US100|DJI|US30|TLT|IWM|VIX)$/;

/** Best-effort class from the ticker when CoinGecko has no coin for it. */
export function kindOf(asset: string, hasCoin: boolean): AssetKind {
  if (FX.test(asset)) return "fx";
  if (COMMODITY.test(asset)) return "commodity";
  if (INDEX.test(asset)) return "index";
  return hasCoin ? "crypto" : "stock";
}

export const KIND_LABEL: Record<AssetKind, string> = { crypto: "Crypto", stock: "Stock", index: "Index", fx: "Currency", commodity: "Commodity" };

const FLAG: Record<string, string> = { EUR: "eu", GBP: "gb", JPY: "jp", AUD: "au", NZD: "nz", CHF: "ch", CAD: "ca", MXN: "mx", CNH: "cn", KRW: "kr", SGD: "sg", HKD: "hk" };
/** Commodity futures logos (Au, Ag, Pt, Pd, Cu, oil barrel, gas) as Financial Modeling Prep publishes them. */
const COMMODITY_LOGO: Record<string, string> = {
  XAU: "GCUSD", GOLD: "GCUSD", XAG: "XAGUSD", SILVER: "XAGUSD", XPT: "PLUSD", PLATINUM: "PLUSD", XPD: "PAUSD", PALLADIUM: "PAUSD",
  XCU: "HGUSD", COPPER: "HGUSD", WTI: "CLUSD", WTIOIL: "CLUSD", CL: "CLUSD", USOIL: "CLUSD", BZ: "CLUSD", BRENT: "CLUSD", UKOIL: "CLUSD", NATGAS: "NGUSD", NG: "NGUSD",
};
/** Perp tickers whose listed equity trades under another symbol. */
const STOCK_ALIAS: Record<string, string> = { SP500: "SPY", US500: "SPY", SPX: "SPY", NAS100: "QQQ", US100: "QQQ", NDX: "QQQ", US30: "DIA", DJI: "DIA", SAMSUNG: "005930.KS", SKHYNIX: "000660.KS", SPACEX: "SPCX" };

/**
 * A real logo for assets CoinGecko does not track: the currency's flag for FX, the exchange-traded logo
 * for stocks, indices and commodities. Null when there is nothing sensible to show.
 */
export function fallbackLogo(asset: string, kind: AssetKind): string | null {
  const a = asset.toUpperCase();
  if (kind === "fx") {
    const ccy = a.length === 6 ? (a.startsWith("USD") ? a.slice(3) : a.slice(0, 3)) : a;
    return FLAG[ccy] ? `https://flagcdn.com/w80/${FLAG[ccy]}.png` : null;
  }
  if (kind === "commodity") return COMMODITY_LOGO[a] ? `https://financialmodelingprep.com/image-stock/${COMMODITY_LOGO[a]}.png` : null;
  if (kind === "stock" || kind === "index") return /^[A-Z0-9.]{1,12}$/.test(STOCK_ALIAS[a] ?? a) ? `https://financialmodelingprep.com/image-stock/${STOCK_ALIAS[a] ?? a}.png` : null;
  return null;
}

const NAMES: Record<string, string> = {
  XAU: "Gold", GOLD: "Gold", XAG: "Silver", SILVER: "Silver", XPT: "Platinum", PLATINUM: "Platinum", XPD: "Palladium", PALLADIUM: "Palladium",
  XCU: "Copper", COPPER: "Copper", WTI: "WTI crude oil", WTIOIL: "WTI crude oil", CL: "WTI crude oil", USOIL: "WTI crude oil", BZ: "Brent crude oil", BRENT: "Brent crude oil", UKOIL: "Brent crude oil",
  NATGAS: "Natural gas", NG: "Natural gas", SP500: "S&P 500", US500: "S&P 500", SPX: "S&P 500", NAS100: "Nasdaq 100", US100: "Nasdaq 100", TLT: "20+ year Treasuries", SAMSUNG: "Samsung Electronics", SKHYNIX: "SK hynix", SPACEX: "SpaceX", BABA: "Alibaba", CRDO: "Credo Technology", URNM: "Sprott Uranium Miners ETF",
};
const CCY: Record<string, string> = { EUR: "Euro", GBP: "British pound", JPY: "Japanese yen", AUD: "Australian dollar", NZD: "New Zealand dollar", CHF: "Swiss franc", CAD: "Canadian dollar", MXN: "Mexican peso", USD: "US dollar" };

/** A readable name for assets CoinGecko has no coin for. */
export function assetName(asset: string, kind: AssetKind): string {
  const a = asset.toUpperCase();
  if (NAMES[a]) return NAMES[a];
  if (kind === "fx") {
    if (a.length === 6 && CCY[a.slice(0, 3)] && CCY[a.slice(3)]) return `${CCY[a.slice(0, 3)]} / ${CCY[a.slice(3)]}`;
    if (CCY[a]) return `${CCY[a]} / US dollar`;
  }
  return asset;
}
