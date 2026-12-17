import type { Metadata, Viewport } from "next";
import "./globals.css";
import "@fontsource-variable/sora";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/geist-mono";

import { Toaster } from "sonner";
import { Providers } from "./providers";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";


export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#06060c",
};

const DESC =
  "Market-neutral funding rate arbitrage on Solana, priced with live CoinGecko data. Deposit USDC or USDT, earn the spread, withdraw through a timelocked queue.";

export const metadata: Metadata = {
  title: "Janus | Earn the funding rate without betting on price",
  description: DESC,
  metadataBase: new URL("https://janushq.xyz"),
  openGraph: {
    title: "Janus | Earn the funding rate without betting on price",
    description: DESC,
    url: "https://janushq.xyz",
    siteName: "Janus",
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Janus | Earn the funding rate without betting on price",
    description: DESC,
  },
  formatDetection: { telephone: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark antialiased" suppressHydrationWarning>
      <body
        className="min-h-screen min-h-dvh flex flex-col relative font-sans"
        suppressHydrationWarning
      >
        <Providers>
          <Navbar />
          <main className="flex-1 w-full flex flex-col relative z-0">{children}</main>
          <Footer />
          <Toaster theme="dark" position="bottom-center" toastOptions={{ style: { background: "rgb(12,12,20)", border: "1px solid rgb(30,30,46)", color: "rgb(238,238,245)" } }} />
        </Providers>
      </body>
    </html>
  );
}
