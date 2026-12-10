import React from "react";

const UTM = "?utm_source=janus&utm_medium=referral";

/** Attribution placed next to any data that comes from the CoinGecko API (per the CoinGecko attribution guide). */
export default function CoinGeckoCredit({ onchain = false, className = "" }: { onchain?: boolean; className?: string }) {
  return (
    <p className={`text-xs text-muted ${className}`}>
      Data provided by{" "}
      <a href={`https://www.coingecko.com${UTM}`} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-foreground">CoinGecko</a>
      {onchain && (
        <>
          {" · "}On-chain data provided by{" "}
          <a href={`https://www.geckoterminal.com${UTM}`} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-foreground">GeckoTerminal</a>
        </>
      )}
    </p>
  );
}
