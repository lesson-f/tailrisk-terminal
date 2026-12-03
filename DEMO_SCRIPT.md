# TailRisk Terminal — 3-Minute Demo Video Script

Target length: **2:45** (strictly under the 3-minute hackathon cap).  
Setup before recording: Run `npm run dev`, open `http://localhost:5173` at 1440×900 dark mode, ensure a liquid trending Solana pool (or SOL/USDC / JUP / tokenized RWA pool) is loaded.

---

### 0:00 – 0:25 | The Problem & Hook
- **Screen:** TailRisk Terminal loaded with live Solana pools on the left and Risk Grade + Mint/Freeze authority badges across the top.
- **Narration:**
  > "On Solana DEXs, traders and LPs lose millions to risks that price charts hide: headline LP APRs that ignore impermanent loss and out-of-range downtime, paper backtests that ignore AMM slippage on long-tail pools, and SPL tokens with active freeze authorities. Meet **TailRisk Terminal** — a quantitative risk, LP stress-test, and execution-sizing terminal built on live **CoinGecko Onchain API** data and **Solana Mainnet RPC**."

### 0:25 – 0:55 | Live Pool Discovery & Solana On-Chain Authority Audit
- **Action:** Click a trending Solana pool (or search `JUP` or a tokenized stock pool like `BRK.Bx` / `TSLAx`), then click **Audit Factors** to expand the transparent Risk Score breakdown.
- **Narration:**
  > "On the left, we pull live trending Solana pools and cross-DEX search results straight from CoinGecko's onchain API — covering memecoins, DeFi tokens, and tokenized real-world assets. Whenever you select a pool, TailRisk queries **Solana Mainnet RPC** in real time to verify whether the SPL Mint Authority and Freeze Authority are renounced, combines that with CoinGecko TVL, FDV-to-liquidity ratio, volatility, and anomalous trade flags, and scores every factor transparently."

### 0:55 – 1:35 | CLMM LP Stress-Test & Cross-DEX Pool Comparator
- **Action:** Stay on **LP Stress-Test & Pool Compare**. Adjust the CLMM Lower/Upper range sliders (e.g., from ±20% down to ±8%) and toggle between **Concentrated CLMM** and **Full-Range CPMM**, pointing out how In-Range % drops and LP Total vs. 50/50 HODL updates immediately. Scroll down to the **Cross-DEX Pool Comparator** table (Raydium / Orca / Meteora).
- **Narration:**
  > "In the LP Stress-Test tab, we pull 7-day hourly or 90-day daily pool OHLCV from CoinGecko and replay exact Uniswap v3 / Raydium CLMM math candle by candle. Tightening the range boosts capital efficiency, but watch how out-of-range candles earn **zero fees** while impermanent loss compounds. Every formula and competing-LP assumption is printed directly below the chart. Down here, CoinGecko's token-pools endpoint lets LPs compare Raydium, Orca, and Meteora pools for the exact same token in one click."

### 1:35 – 2:10 | Execution Price-Impact Curve & Live Solana Action (Blink) Guard
- **Action:** Click **Execution Slippage & Blink Guard**. Slide **Max Slippage Budget** to `100 bps`, point at the **Max Safe Order (Stressed CLMM)** KPI and red danger bars on larger sizes. Click **Test Live Solana Action** to show the live `/api/actions/risk-check` Blink metadata & verdict JSON. Scroll briefly to show real recent CoinGecko on-chain swaps with Solscan links.
- **Narration:**
  > "Before executing a swap, the Execution tab computes both constant-product and stressed CLMM price impact across order sizes and solves the closed-form **Max Safe Order Size** for your slippage budget. We also ship a spec-compliant **Solana Actions / Blink** risk-guard endpoint (`/actions.json` and `/api/actions/risk-check`). Clicking 'Test Live Solana Action' runs a live pre-trade check and warns or blocks high-slippage orders before routing to Jupiter."

### 2:10 – 2:45 | Slippage-Aware Backtester & Solana Treasury Exit-Risk
- **Action:** Click **Slippage-Aware Backtester** — point out the gap between **Paper Gross Equity (blue dashed)** and **Net Executable Equity (green)** after AMM slippage and fees, and click **Export Audit JSON**. Then click **Solana Wallet / Treasury Exit-Risk**, click one of the public Solana address presets (or connect Phantom), and show live SPL holdings, HHI concentration, and weighted exit slippage.
- **Narration:**
  > "Finally, our Slippage-Aware Backtester runs causal EMA, RSI, or Breakout rules on real pool OHLCV and explicitly exposes the hidden drag between paper returns and net executable returns — with one-click JSON audit export. And in the **Wallet / Treasury** tab, connect Phantom or paste any Solana address to read live SPL and Token-2022 balances from Solana RPC, price them via CoinGecko batch token prices, and stress-test full-exit liquidation slippage. Runs locally in one command with zero API key needed, and upgrades seamlessly to CoinGecko Analyst Pro via `.env`. Thank you!"
