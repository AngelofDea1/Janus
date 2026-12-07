"use client";

import React, { useState, useEffect } from "react";
import { useWallet, useConnection, useAnchorWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  Shield,
  ArrowDownUp,
  Settings,
  Info,
  Wallet,
  ChevronDown,
  Activity,
  Check,
  Loader2,
  ExternalLink
} from "lucide-react";
import AssetLogo from "@/components/AssetLogo";
import JanusLogo from "@/components/JanusLogo";
import JanusCoinLogo from "@/components/JanusCoinLogo";
import ConnectWallet from "@/components/ConnectWallet";
import WithdrawalQueue from "@/components/WithdrawalQueue";
import { getSolscanTxUrl } from "@/lib/constants";
import {
  JanusAsset,
  JANUS_ASSETS,
  JANUS_MINTS,
  FAUCET_AMOUNT,
  ata,
  claimPda,
  configPda,
  getJanusProgram,
  readableError,
  toBaseUnits,
  withdrawalPda,
} from "@/lib/janusProgram";
import { useJanusVault } from "@/hooks/useJanusVault";

export default function ArbitrageApp() {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  const anchorWallet = useAnchorWallet();

  const [activeMode, setActiveMode] = useState<"deposit" | "withdraw">("deposit");
  const [selectedAsset, setSelectedAsset] = useState<JanusAsset>("USDC");
  const [showAssetSelector, setShowAssetSelector] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [slippage, setSlippage] = useState("0.5");

  const [depositAmount, setDepositAmount] = useState("");
  const [withdrawShares, setWithdrawShares] = useState("");

  const [solBalance, setSolBalance] = useState<number>(0);
  const vault = useJanusVault(selectedAsset);

  const [isProcessing, setIsProcessing] = useState(false);
  const [txHash, setTxHash] = useState<string | undefined>(undefined);
  const [txType, setTxType] = useState<"faucet" | "deposit" | "withdraw" | "claim" | null>(null);
  const [txSuccess, setTxSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Read real SOL balance
  useEffect(() => {
    let isMounted = true;
    async function fetchSol() {
      if (!publicKey || !connected) return;
      try {
        const bal = await connection.getBalance(publicKey, 'confirmed');
        if (isMounted) setSolBalance(Number(bal) / LAMPORTS_PER_SOL);
      } catch (e) {
        console.warn("Could not fetch on-chain SOL balance:", e);
      }
    }
    fetchSol();
    return () => { isMounted = false; };
  }, [publicKey, connected, connection, txHash]);

  const activeBalance = vault.walletAsset;
  const activeUserShares = vault.walletShares;
  const activeVaultAddress = vault.vaultAddress.toBase58();
  const fmtPrice = vault.sharePrice.toFixed(4);

  // Runs one program call with shared loading / error / success handling
  const runTx = async (type: "faucet" | "deposit" | "withdraw" | "claim", send: () => Promise<string>) => {
    if (!anchorWallet || !publicKey) {
      setErrorMsg("Connect your wallet first");
      return false;
    }
    setIsProcessing(true);
    setErrorMsg(null);
    setTxType(type);
    setTxSuccess(false);
    try {
      const signature = await send();
      setTxHash(signature);
      setTxSuccess(true);
      await vault.refresh();
      return true;
    } catch (err) {
      console.error(`[janus] ${type} failed`, err);
      setErrorMsg(readableError(err));
      return false;
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFaucet = () =>
    runTx("faucet", () =>
      getJanusProgram(connection, anchorWallet)
        .methods.faucet()
        .accountsPartial({
          user: publicKey!,
          config: configPda(),
          mint: JANUS_MINTS[selectedAsset],
          userToken: ata(JANUS_MINTS[selectedAsset], publicKey!),
          claim: claimPda(selectedAsset, publicKey!),
        })
        .rpc()
    );

  const handleDeposit = async () => {
    const amount = parseFloat(depositAmount);
    if (!amount || amount <= 0) {
      setErrorMsg("Please enter a valid amount");
      return;
    }
    if (amount > activeBalance) {
      setErrorMsg(`Insufficient ${selectedAsset} balance`);
      return;
    }
    if (!vault.shareMint || !vault.vaultTokens) {
      setErrorMsg("Vault not loaded yet, try again in a moment");
      return;
    }
    const ok = await runTx("deposit", () =>
      getJanusProgram(connection, anchorWallet)
        .methods.deposit(toBaseUnits(depositAmount))
        .accountsPartial({
          user: publicKey!,
          config: configPda(),
          vault: vault.vaultAddress,
          assetMint: JANUS_MINTS[selectedAsset],
          shareMint: vault.shareMint!,
          vaultTokens: vault.vaultTokens!,
          userAsset: ata(JANUS_MINTS[selectedAsset], publicKey!),
          userShares: ata(vault.shareMint!, publicKey!),
        })
        .rpc()
    );
    if (ok) setDepositAmount("");
  };

  const handleWithdraw = async () => {
    const amount = parseFloat(withdrawShares);
    if (!amount || amount <= 0) {
      setErrorMsg("Please enter a valid amount");
      return;
    }
    if (amount > activeUserShares) {
      setErrorMsg(`Insufficient j${selectedAsset} share balance`);
      return;
    }
    if (!vault.shareMint) {
      setErrorMsg("Vault not loaded yet, try again in a moment");
      return;
    }
    const ok = await runTx("withdraw", async () => {
      const program = getJanusProgram(connection, anchorWallet);
      // request PDA is seeded by the vault's next request id, so read it fresh
      const v = await program.account.vault.fetch(vault.vaultAddress);
      return program.methods
        .requestWithdrawal(toBaseUnits(withdrawShares))
        .accountsPartial({
          user: publicKey!,
          vault: vault.vaultAddress,
          shareMint: vault.shareMint!,
          userShares: ata(vault.shareMint!, publicKey!),
          request: withdrawalPda(vault.vaultAddress, v.nextRequestId),
        })
        .rpc();
    });
    if (ok) setWithdrawShares("");
  };

  const handleClaim = (requestAddress: string) =>
    runTx("claim", () =>
      getJanusProgram(connection, anchorWallet)
        .methods.completeWithdrawal()
        .accountsPartial({
          user: publicKey!,
          vault: vault.vaultAddress,
          vaultTokens: vault.vaultTokens!,
          request: new PublicKey(requestAddress),
          assetMint: JANUS_MINTS[selectedAsset],
          userAsset: ata(JANUS_MINTS[selectedAsset], publicKey!),
        })
        .rpc()
    );

  return (
    <div className="relative min-h-screen bg-background pt-32 pb-24 flex justify-center overflow-hidden">
      {/* Subtle Premium Background Mesh */}
      <div className="absolute top-[10%] left-[20%] w-[30%] h-[40%] rounded-full bg-accent/5 dark:bg-accent/10 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[20%] right-[20%] w-[40%] h-[30%] rounded-full bg-violet-500/5 dark:bg-violet-500/10 blur-[100px] pointer-events-none" />

      <div className="relative z-10 w-full max-w-[480px] px-4">
        {/* Main Swap/Deposit Widget */}
        <div className="bg-panel border border-borderLine rounded-3xl p-2 shadow-premium dark:shadow-premium-dark backdrop-blur-xl transition-all">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-4">
            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={() => { setActiveMode("deposit"); setErrorMsg(null); setTxSuccess(false); }}
                className={`font-semibold text-lg transition-colors ${activeMode === "deposit" ? "text-foreground" : "text-slate-400 hover:text-slate-300"}`}
              >
                Deposit
              </button>
              <button
                onClick={() => { setActiveMode("withdraw"); setErrorMsg(null); setTxSuccess(false); }}
                className={`font-semibold text-lg transition-colors ${activeMode === "withdraw" ? "text-foreground" : "text-slate-400 hover:text-slate-300"}`}
              >
                Withdraw
              </button>
            </div>
            <div className="relative">
              <button
                onClick={() => setShowSettings(!showSettings)}
                className={`p-2 rounded-xl transition-colors ${showSettings ? "bg-black/5 dark:bg-white/5 text-foreground" : "text-slate-400 hover:bg-black/5 dark:hover:bg-white/5"}`}
              >
                <Settings className="w-5 h-5" />
              </button>

              {showSettings && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-panel border border-borderLine rounded-2xl p-4 shadow-premium dark:shadow-premium-dark z-50 animate-in fade-in slide-in-from-top-2">
                  <div className="text-sm font-semibold mb-3">Transaction Settings</div>
                  <div className="text-xs text-slate-500 mb-2">Slippage Tolerance</div>
                  <div className="flex gap-2 mb-3">
                    {["0.1", "0.5", "1.0"].map((val) => (
                      <button
                        key={val}
                        onClick={() => setSlippage(val)}
                        className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${slippage === val
                            ? "bg-accent text-white"
                            : "bg-black/5 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-black/10 dark:hover:bg-white/10"
                          }`}
                      >
                        {val}%
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <input
                      type="number"
                      value={slippage}
                      onChange={(e) => setSlippage(e.target.value)}
                      placeholder="Custom"
                      className="w-full bg-black/5 dark:bg-[#09090b] border border-borderLine rounded-lg px-3 py-2 text-sm text-foreground focus:outline-none focus:border-accent/50"
                    />
                    <span className="absolute right-3 top-2 text-sm text-slate-400">%</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {activeMode === "deposit" ? (
            <div className="p-2">
              {/* Deposit Input Box */}
              <div className="bg-black/5 dark:bg-[#09090b] rounded-2xl p-4 border border-transparent focus-within:border-accent/30 transition-colors">
                <div className="flex justify-between items-center text-xs sm:text-sm text-slate-500 mb-2 font-medium">
                  <span>Deposit {selectedAsset}</span>
                  <span className="flex items-center gap-1.5 font-mono">
                    Balance: {activeBalance.toFixed(2)}
                    <button
                      onClick={() => setDepositAmount(activeBalance.toString())}
                      className="text-accent hover:text-accentHover font-semibold min-h-0 min-w-0 h-auto w-auto px-1.5 py-0.5 rounded hover:bg-accent/10 transition-colors"
                    >
                      Max
                    </button>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <input
                    type="number"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    placeholder="0.0"
                    className="w-3/5 bg-transparent text-3xl font-bold font-heading text-foreground focus:outline-none placeholder:text-slate-400"
                  />
                  <div className="relative">
                    <button
                      onClick={() => setShowAssetSelector(!showAssetSelector)}
                      className="flex items-center gap-2 bg-white dark:bg-[#18181b] border border-borderLine px-3 py-1.5 rounded-full shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                    >
                      <AssetLogo asset={selectedAsset} size={24} />
                      <span className="font-semibold text-sm text-foreground">{selectedAsset}</span>
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    </button>

                    {showAssetSelector && (
                      <div className="absolute right-0 top-full mt-2 w-36 bg-panel border border-borderLine rounded-xl shadow-premium dark:shadow-premium-dark p-1 z-50">
                        {JANUS_ASSETS.map((asset) => (
                          <button
                            key={asset}
                            onClick={() => {
                              setSelectedAsset(asset);
                              setShowAssetSelector(false);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-foreground"
                          >
                            <AssetLogo asset={asset} size={20} />
                            <span className="font-medium">{asset}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Arrow Indicator */}
              <div className="flex justify-center -my-2 relative z-10">
                <div className="p-1.5 rounded-full bg-panel border border-borderLine shadow-sm">
                  <ArrowDownUp className="w-4 h-4 text-slate-400" />
                </div>
              </div>

              {/* Receive jAsset Output */}
              <div className="bg-black/5 dark:bg-[#09090b] rounded-2xl p-4 border border-transparent mb-4">
                <div className="text-xs sm:text-sm text-slate-500 mb-2 font-medium">
                  Receive Vault Shares
                </div>
                <div className="flex items-center justify-between">
                  <div className="text-3xl font-bold font-heading text-foreground">
                    {depositAmount ? (parseFloat(depositAmount) / vault.sharePrice).toFixed(2) : "0.0"}
                  </div>
                  <div className="flex items-center gap-2 bg-white dark:bg-[#18181b] border border-borderLine px-3 py-1.5 rounded-full shadow-sm">
                    <AssetLogo asset={selectedAsset} size={24} />
                    <span className="font-semibold text-sm text-foreground">j{selectedAsset}</span>
                  </div>
                </div>
              </div>

              {/* Devnet faucet */}
              {connected && (
                <div className="flex items-center justify-between mb-3 px-1 text-xs text-slate-500">
                  <span>Need test {selectedAsset}? Devnet faucet gives {FAUCET_AMOUNT.toLocaleString()} every 6h.</span>
                  <button
                    onClick={handleFaucet}
                    disabled={isProcessing}
                    className="text-accent hover:text-accentHover font-semibold px-2 py-1 rounded hover:bg-accent/10 transition-colors disabled:opacity-50"
                  >
                    {isProcessing && txType === "faucet" ? "Minting..." : `Get ${selectedAsset}`}
                  </button>
                </div>
              )}

              {/* Quick Percentages */}
              <div className="flex gap-2 mb-4">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => {
                      const calculated = ((activeBalance * pct) / 100).toFixed(2);
                      setDepositAmount(calculated);
                    }}
                    className="flex-1 py-1.5 rounded-lg border border-borderLine text-xs font-mono font-medium text-slate-500 hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5 transition-all"
                  >
                    {pct === 100 ? "Max" : `${pct}%`}
                  </button>
                ))}
              </div>

              {/* Error or Success Banners */}
              {errorMsg && (
                <div className="mb-3 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-start gap-2">
                  <Info className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {txSuccess && txHash && (
                <div className="mb-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
                  <div className="flex items-center gap-1.5 font-bold mb-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>{txType === "faucet" ? `${FAUCET_AMOUNT.toLocaleString()} test ${selectedAsset} sent to your wallet` : "Deposit Successful on Solana!"}</span>
                  </div>
                  <a
                    href={getSolscanTxUrl(txHash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[11px] underline opacity-90 hover:opacity-100 font-mono break-all"
                  >
                    <span>Tx: {txHash.substring(0, 20)}...</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              )}

              {/* Action Button */}
              {!connected ? (
                <div className="flex justify-center w-full">
                  <ConnectWallet />
                </div>
              ) : (
                <button
                  onClick={handleDeposit}
                  disabled={isProcessing || !depositAmount}
                  className={`group relative overflow-hidden w-full py-4 rounded-2xl font-bold text-lg flex items-center justify-center gap-2 transition-all ${
                    !depositAmount
                      ? "bg-black/5 dark:bg-white/5 text-slate-400 cursor-not-allowed"
                      : isProcessing
                        ? "bg-foreground/50 text-background cursor-wait"
                        : "border-2 border-foreground bg-transparent text-foreground shadow-sm active:scale-[0.98]"
                  }`}
                >
                  {depositAmount && !isProcessing && (
                    <div className="absolute inset-0 bg-foreground translate-y-[100%] group-hover:translate-y-0 transition-transform duration-300 ease-out" />
                  )}
                  <span className="relative z-10 group-hover:text-background transition-colors duration-300 flex items-center justify-center gap-2 font-semibold">
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Confirming on Solana...</span>
                      </>
                    ) : !depositAmount ? (
                      "Enter an amount"
                    ) : (
                      `Deposit ${depositAmount} ${selectedAsset}`
                    )}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="p-2">
              {/* Withdraw Input Box */}
              <div className="bg-black/5 dark:bg-[#09090b] rounded-2xl p-4 border border-transparent focus-within:border-accent/30 transition-colors">
                <div className="flex justify-between items-center text-xs sm:text-sm text-slate-500 mb-2 font-medium">
                  <span>Withdraw {selectedAsset}</span>
                  <span className="flex items-center gap-1.5 font-mono">
                    Available: {activeUserShares.toFixed(2)}
                    <button
                      onClick={() => setWithdrawShares(activeUserShares.toString())}
                      className="text-accent hover:text-accentHover font-semibold min-h-0 min-w-0 h-auto w-auto px-1.5 py-0.5 rounded hover:bg-accent/10 transition-colors"
                    >
                      Max
                    </button>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <input
                    type="number"
                    value={withdrawShares}
                    onChange={(e) => setWithdrawShares(e.target.value)}
                    placeholder="0.0"
                    className="w-3/5 bg-transparent text-3xl font-bold font-heading text-foreground focus:outline-none placeholder:text-slate-400"
                  />
                  <div className="relative">
                    <button
                      onClick={() => setShowAssetSelector(!showAssetSelector)}
                      className="flex items-center gap-2 bg-white dark:bg-[#18181b] border border-borderLine px-3 py-1.5 rounded-full shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                    >
                      <AssetLogo asset={selectedAsset} size={24} />
                      <span className="font-semibold text-sm text-foreground">j{selectedAsset}</span>
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    </button>

                    {showAssetSelector && (
                      <div className="absolute right-0 top-full mt-2 w-36 bg-panel border border-borderLine rounded-xl shadow-premium dark:shadow-premium-dark p-1 z-50">
                        {JANUS_ASSETS.map((asset) => (
                          <button
                            key={asset}
                            onClick={() => {
                              setSelectedAsset(asset);
                              setShowAssetSelector(false);
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2 text-sm rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-foreground"
                          >
                            <AssetLogo asset={asset} size={20} />
                            <span className="font-medium">j{asset}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Arrow Indicator */}
              <div className="flex justify-center -my-2 relative z-10">
                <div className="p-1.5 rounded-full bg-panel border border-borderLine shadow-sm">
                  <ArrowDownUp className="w-4 h-4 text-slate-400" />
                </div>
              </div>

              {/* Receive Output */}
              <div className="bg-black/5 dark:bg-[#09090b] rounded-2xl p-4 border border-transparent mb-4">
                <div className="text-xs sm:text-sm text-slate-500 mb-2 font-medium">
                  Receive Asset
                </div>
                <div className="flex items-center justify-between">
                  <div className="text-3xl font-bold font-heading text-foreground">
                    {withdrawShares ? (parseFloat(withdrawShares) * vault.sharePrice).toFixed(2) : "0.0"}
                  </div>
                  <div className="flex items-center gap-2 bg-white dark:bg-[#18181b] border border-borderLine px-3 py-1.5 rounded-full shadow-sm">
                    <AssetLogo asset={selectedAsset} size={24} />
                    <span className="font-semibold text-sm text-foreground">{selectedAsset}</span>
                  </div>
                </div>
              </div>

              {/* Quick Percentages */}
              <div className="flex gap-2 mb-4">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    onClick={() => {
                      const calculated = ((activeUserShares * pct) / 100).toFixed(2);
                      setWithdrawShares(calculated);
                    }}
                    className="flex-1 py-1.5 rounded-lg border border-borderLine text-xs font-mono font-medium text-slate-500 hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5 transition-all"
                  >
                    {pct === 100 ? "Max" : `${pct}%`}
                  </button>
                ))}
              </div>

              {/* Error or Success Banners */}
              {errorMsg && (
                <div className="mb-3 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs flex items-start gap-2">
                  <Info className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {txSuccess && txHash && (
                <div className="mb-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs">
                  <div className="flex items-center gap-1.5 font-bold mb-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>{txType === "claim" ? `${selectedAsset} sent to your wallet` : `Withdrawal requested. Claim it below once the delay ends.`}</span>
                  </div>
                  <a
                    href={getSolscanTxUrl(txHash)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-[11px] underline opacity-90 hover:opacity-100 font-mono break-all"
                  >
                    <span>Tx: {txHash.substring(0, 20)}...</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              )}

              {/* Action Button */}
              {!connected ? (
                <div className="flex justify-center w-full">
                  <ConnectWallet />
                </div>
              ) : (
                <button
                  onClick={handleWithdraw}
                  disabled={isProcessing || !withdrawShares}
                  className={`group relative overflow-hidden w-full py-4 rounded-2xl font-bold text-lg flex items-center justify-center gap-2 transition-all ${
                    !withdrawShares
                      ? "bg-black/5 dark:bg-white/5 text-slate-400 cursor-not-allowed"
                      : isProcessing
                        ? "bg-foreground/50 text-background cursor-wait"
                        : "border-2 border-foreground bg-transparent text-foreground shadow-sm active:scale-[0.98]"
                  }`}
                >
                  {withdrawShares && !isProcessing && (
                    <div className="absolute inset-0 bg-foreground translate-y-[100%] group-hover:translate-y-0 transition-transform duration-300 ease-out" />
                  )}
                  <span className="relative z-10 group-hover:text-background transition-colors duration-300 flex items-center justify-center gap-2 font-semibold">
                    {isProcessing ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Confirming on Solana...</span>
                      </>
                    ) : !withdrawShares ? (
                      "Enter an amount"
                    ) : (
                      `Withdraw ${withdrawShares} j${selectedAsset}`
                    )}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Info Card Below Widget */}
        <div className="mt-6 bg-panel border border-borderLine rounded-2xl p-4 text-sm shadow-sm">
          <div className="flex justify-between py-2 border-b border-borderLine/50">
            <span className="text-slate-500 flex items-center gap-1">
              Live APY
            </span>
            <span className="font-semibold text-emerald-400 font-mono">
              {vault.apyPct.toFixed(2)}%
            </span>
          </div>
          <div className="flex justify-between py-2 border-b border-borderLine/50">
            <span className="text-slate-500 flex items-center gap-1">
              Share Price
            </span>
            <span className="font-semibold text-foreground font-mono">1 j{selectedAsset} = {fmtPrice} {selectedAsset}</span>
          </div>
          <div className="flex justify-between py-2 border-b border-borderLine/50">
            <span className="text-slate-500 flex items-center gap-1">
              Network Gas Fee
            </span>
            <span className="font-semibold text-foreground font-mono">~0.000005 SOL (~$0.001)</span>
          </div>
          <div className="flex justify-between py-2">
            <span className="text-slate-500 flex items-center gap-1">
              Solana Vault PDA <Shield className="w-3 h-3 text-purple-400" />
            </span>
            <span className="font-mono text-xs text-foreground bg-black/5 dark:bg-white/5 px-2 py-0.5 rounded">
              {activeVaultAddress.slice(0, 6)}...{activeVaultAddress.slice(-4)}
            </span>
          </div>
        </div>

        {/* Settlement Queue in Withdraw Mode */}
        {activeMode === "withdraw" && (
          <div className="mt-8">
            <WithdrawalQueue
              asset={selectedAsset}
              requests={vault.requests}
              withdrawalDelay={vault.withdrawalDelay}
              isProcessing={isProcessing}
              onClaim={handleClaim}
            />
          </div>
        )}
      </div>
    </div>
  );
}
