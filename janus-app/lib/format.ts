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

export const spreadPct = (s: string | number) => {
  const t = String(s).trim();
  return `${t.startsWith("+") || t.startsWith("-") ? "" : "+"}${t}${t.endsWith("%") ? "" : "%"}`;
};
