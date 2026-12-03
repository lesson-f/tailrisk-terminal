import type { Express, Request, Response } from 'express';
import { getPoolByAddress, getPoolTrades } from './coingecko.js';
import { auditSplMint } from './solana.js';
import { computePoolRisk, simulateExecutionCurve } from '../shared/quant.js';

const ACTIONS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Content-Encoding, Accept-Encoding',
  'X-Action-Version': '2.1.3',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
};

function applyActionHeaders(res: Response): void {
  for (const [k, v] of Object.entries(ACTIONS_HEADERS)) {
    res.setHeader(k, v);
  }
}

/**
 * Registers spec-compliant Solana Actions / Dialect Blinks endpoints:
 * - GET /actions.json
 * - GET /api/actions/risk-check?pool=<address>&budgetBps=100
 * - POST /api/actions/risk-check?pool=<address>&amountUsd=<usd>
 */
export function registerSolanaActions(app: Express): void {
  app.options(['/actions.json', '/api/actions/risk-check'], (_req, res) => {
    applyActionHeaders(res);
    res.status(204).end();
  });

  app.get('/actions.json', (_req: Request, res: Response) => {
    applyActionHeaders(res);
    res.json({
      rules: [
        {
          pathPattern: '/pool/*',
          apiPath: '/api/actions/risk-check?pool=*',
        },
        {
          pathPattern: '/api/actions/**',
          apiPath: '/api/actions/**',
        },
      ],
    });
  });

  app.get('/api/actions/risk-check', async (req: Request, res: Response) => {
    applyActionHeaders(res);
    const poolAddr = String(req.query.pool || '').trim();
    const budgetBps = Math.max(20, Math.min(500, Number(req.query.budgetBps || '100')));

    if (!poolAddr) {
      res.status(400).json({
        type: 'action',
        title: 'TailRisk Terminal — Pre-Trade Risk Guard',
        icon: 'https://assets.coingecko.com/coins/images/4128/large/solana.png',
        description: 'Pass ?pool=<solana_pool_address> to inspect live CoinGecko liquidity depth, on-chain SPL authority risk, and max safe order size.',
        label: 'Provide ?pool=<address>',
        disabled: true,
      });
      return;
    }

    try {
      const [{ pool }, tradesRes] = await Promise.all([
        getPoolByAddress(poolAddr),
        getPoolTrades(poolAddr).catch(() => ({ trades: [] })),
      ]);
      const mintAudit = await auditSplMint(pool.baseToken.address).catch(() => null);
      const risk = computePoolRisk(pool, tradesRes.trades, mintAudit);
      const exec = simulateExecutionCurve(pool.reserveUsd, pool.estimatedFeeBps, budgetBps);

      const safeOrderStr = `$${Math.round(exec.maxSafeOrderStressedUsd).toLocaleString()}`;
      const tvlStr = `$${Math.round(pool.reserveUsd).toLocaleString()}`;
      const mintFlag = mintAudit?.verifiedOnChain
        ? `MintAuth: ${mintAudit.mintAuthority ? 'ACTIVE' : 'Renounced'} | FreezeAuth: ${mintAudit.freezeAuthority ? 'ACTIVE' : 'Renounced'}`
        : 'MintAuth: Unverified';

      res.json({
        type: 'action',
        icon:
          pool.baseToken.imageUrl ||
          'https://assets.coingecko.com/coins/images/4128/large/solana.png',
        title: `TailRisk Guard: ${pool.name} [Grade ${risk.grade} · ${risk.overallScore}/100]`,
        description:
          `TVL ${tvlStr} on ${pool.dexName}. Max Safe Order (stressed ≤${budgetBps} bps): ${safeOrderStr}. ${mintFlag}. Data by CoinGecko API + Solana Mainnet RPC.`,
        label: `Audit Order Size`,
        links: {
          actions: [
            {
              type: 'post',
              label: `Check $1,000 Impact`,
              href: `/api/actions/risk-check?pool=${encodeURIComponent(pool.address)}&amountUsd=1000`,
            },
            {
              type: 'post',
              label: `Check Safe Cap (${safeOrderStr})`,
              href: `/api/actions/risk-check?pool=${encodeURIComponent(pool.address)}&amountUsd=${Math.max(100, Math.round(exec.maxSafeOrderStressedUsd))}`,
            },
            {
              type: 'post',
              label: 'Custom USD Size',
              href: `/api/actions/risk-check?pool=${encodeURIComponent(pool.address)}&amountUsd={amountUsd}`,
              parameters: [
                {
                  name: 'amountUsd',
                  label: 'Order Size (USD)',
                  required: true,
                },
              ],
            },
          ],
        },
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to build Solana Action metadata',
      });
    }
  });

  app.post('/api/actions/risk-check', async (req: Request, res: Response) => {
    applyActionHeaders(res);
    const poolAddr = String(req.query.pool || '').trim();
    const amountUsd = Math.max(10, Number(req.query.amountUsd || req.body?.data?.amountUsd || '1000'));
    const account = String(req.body?.account || '').trim();

    if (!poolAddr) {
      res.status(400).json({ message: 'Missing pool query parameter' });
      return;
    }

    try {
      const { pool } = await getPoolByAddress(poolAddr);
      const exec = simulateExecutionCurve(pool.reserveUsd, pool.estimatedFeeBps, 100);
      const stressedImpactBps =
        (amountUsd / (exec.stressedOneSideDepthUsd + amountUsd)) * 10_000 + pool.estimatedFeeBps;
      const verdict =
        stressedImpactBps <= 100
          ? 'PASS — Within 100 bps stressed slippage guard'
          : stressedImpactBps <= 300
            ? 'CAUTION — Consider splitting via TWAP / Jupiter DCA'
            : 'BLOCKED BY GUARD — High slippage tail risk (>300 bps)';

      res.json({
        type: 'message',
        message: `${verdict} | Pool: ${pool.name} | Order: $${amountUsd.toLocaleString()} | Est. Stressed Cost: ${stressedImpactBps.toFixed(1)} bps (~$${((amountUsd * stressedImpactBps) / 10_000).toFixed(2)}) | Jupiter Route: https://jup.ag/swap/${pool.quoteToken.address}-${pool.baseToken.address}`,
        account: account || null,
        dataAttribution: 'Data by CoinGecko API',
      });
    } catch (err) {
      res.status(500).json({
        message: err instanceof Error ? err.message : 'Risk check failed',
      });
    }
  });
}
