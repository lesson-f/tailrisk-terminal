# Superteam Earn × CoinGecko "Long Tail" Hackathon — Submission Checklist

- **Track:** Long Tail: Trading & Financial Markets with CoinGecko Data
- **Official Listing URL:** https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
- **Deadline:** **December 15, 2026** (Winner Announcement: December 22, 2026)
- **Prizes:**
  - 1st: **$3,000 USDC** + 1-year CoinGecko API Lite Plan ($5,988 value)
  - 2nd: **$2,000 USDC** + 1-year CoinGecko API Lite Plan ($5,988 value)
  - 3rd: **$1,250 USDC** + 1-year CoinGecko API Lite Plan ($5,988 value)
  - 4th–5th: 1-year CoinGecko API Analyst Plan ($1,548 value)

---

## Step-by-Step Submission Actions (Takes ~20 Minutes Total)

### Step 1: Claim Your Free CoinGecko Analyst API Key (Before Dec 12, 23:59 UTC)
1. Fill out CoinGecko's official hackathon key form: https://tally.so/r/4arjxO
2. Once emailed, put it in your **local** `.env` (and your hosted deployment's environment variables — **NEVER commit `.env` to GitHub!**):
   ```env
   COINGECKO_API_KEY=CG-xxxxxxxxxxxxxxxx
   COINGECKO_API_TIER=pro
   ```
   *(Your app already works without a key too, so you can record and deploy immediately and drop the Analyst key in once it arrives!)*

### Step 2: Push Public GitHub Repository
Run inside `C:\Users\Lenovo\.gemini\antigravity\scratch\tailrisk-terminal`:
```bash
git init
git add .
git status   # DOUBLE-CHECK that NO .env file is staged!
git commit -m "feat: TailRisk Terminal for Solana Long Tail Hackathon"
# Create a public GitHub repo (e.g. tailrisk-terminal), then:
git remote add origin https://github.com/<your-username>/tailrisk-terminal.git
git branch -M main
git push -u origin main
```

### Step 3: Deploy Live Demo URL (Free Tier, ~3 Minutes)
Deploy directly from your public GitHub repo on **Render** (free Web Service) or **Railway**:
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Environment Variables:**
  - `COINGECKO_API_TIER=pro` (once key arrives; otherwise `public`)
  - `COINGECKO_API_KEY=<your-analyst-key>` (optional)
  - `SOLANA_RPC_URL=https://api.mainnet-beta.solana.com` (or free Helius RPC URL for even faster wallet scans!)
- Verify live URL works, including `https://<your-domain>/actions.json`.

### Step 4: Record ≤3-Minute Demo Video
- Follow [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md) (~2:45 total).
- Record with Loom, OBS, or Win+G Xbox Game Bar, upload to **YouTube (Unlisted or Public)** or **Loom**, and verify it is viewable by anyone with the link.

### Step 5: Submit on Superteam Earn
1. Sign in to https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data and connect your Solana wallet (for USDC payout).
2. Paste:
   - **Live App URL** (from Step 3)
   - **Public GitHub Repo URL** (from Step 2)
   - **Demo Video URL** (from Step 4)
3. *(Optional Bonus Visibility)* Post a short demo clip on X tagging `@coingecko_api` and `@superteam` as encouraged in the hackathon kit.
4. *(Optional Scale-Up)* Remember rules allow winning **once per track** with a distinct project! If you want a second shot at another **$3,000 USDC**, we can next build a separate autonomous agent project for **Long Tail: AI Agents with CoinGecko Data** (`https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data`) before Dec 15!
