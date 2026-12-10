export const usd = (n: number, d = 2) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: d, maximumFractionDigits: d });

export const compactUsd = (n: number) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : usd(n, 0);

export const timeAgo = (ts: number) => {
  const d = Date.now() - ts;
  if (d < 5000) return "just now";
  if (d < 60000) return `${Math.floor(d / 1000)}s ago`;
  if (d < 3600000) return `${Math.floor(d / 60000)}m ago`;
  if (d < 86400000) return `${Math.floor(d / 3600000)}h ago`;
  return `${Math.floor(d / 86400000)}d ago`;
};


export const pct = (n: number, d = 2) => `${n.toFixed(d)}%`;
export const signedPct = (n: number, d = 2) => `${n > 0 ? "+" : ""}${n.toFixed(d)}%`;
export const amount = (n: number, d = 2) => n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: Math.min(d, 2) });
export const compact = (n: number) => n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
export const hours = (h: number | null) => (h === null || !Number.isFinite(h) ? "Never" : h < 1 ? `${Math.round(h * 60)}m` : h < 48 ? `${h.toFixed(1)}h` : `${(h / 24).toFixed(1)}d`);
export const duration = (ms: number) => {
  if (ms <= 0) return "Ready";
  const s = Math.ceil(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? (s % 60 ? `${m}m ${s % 60}s` : `${m}m`) : `${s}s`;
};

/** Harvests settled before the CoinGecko keeper (v1 routes) are kept on the ledger but labelled. */
export const isLegacyRoute = (route: string) => !/ short .+ \/ long /.test(route);

/** USD price with sensible precision for anything from BTC to BONK. */
export const price = (n: number) => usd(n, n >= 1 ? 2 : n >= 0.01 ? 4 : n >= 0.0001 ? 6 : 8);
