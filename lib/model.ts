// The token radar's model (radar-2): one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol
// is pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol). The
// snapshot's live-token protocols are kept apart and shown at the market's own values, never mixed
// into the ranked board.
//
// Implied value is an implied fully-diluted value for a token that does not exist yet, and it follows
// only from the snapshot's own figures, in four named steps:
//
//   anchor       = the market's own price of a unit of TVL for this protocol's category:
//                  the median market-cap / TVL ratio of the snapshot's live-token protocols in the
//                  same category, winsorised to [0.01, 5] so one wild comp cannot bend the board,
//                  and shrunk toward the all-category median by the comp count (see
//                  comparableAnchor). A category with few live comps borrows the global median.
//   base         = tvl_usd x anchor
//   momentum     = 1 + clamp(change_7d, -50, 100) / 100 x 0.6     (unreported growth counts as 0)
//   track record = 0.55 + 0.45 x min(age_days, 1460) / 1460      (unknown age counts as 365 days)
//   reach        = 1 + 0.025 x min(chains - 1, 8)                 (each extra chain, up to +20%)
//   implied      = max(1, round(base x momentum x track record x reach))
//
// No protocol name is ever special-cased: comparableAnchor reads the live set, impliedValue scores
// every pre-token row with the same arithmetic, and the dashboard recomputes a row from the same
// stored factors so the page and board.json cannot drift apart.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  ratio_floor: number;
  ratio_cap: number;
  shrink_prior: number;
  min_comps: number;
  momentum_weight: number;
  momentum_floor: number;
  momentum_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  reach_per_chain: number;
  reach_max_extra_chains: number;
}

export const MODEL: ModelConstants = {
  ratio_floor: 0.01,
  ratio_cap: 5,
  shrink_prior: 4,
  min_comps: 3,
  momentum_weight: 0.6,
  momentum_floor: -50,
  momentum_cap: 100,
  maturity_floor: 0.55,
  maturity_range: 0.45,
  maturity_days: 1460,
  unknown_age_days: 365,
  reach_per_chain: 0.025,
  reach_max_extra_chains: 8,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 200;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  model: {
    anchor_multiple: number;
    anchor_peers: number;
    anchor_source: 'category' | 'global';
    momentum_pct: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    reach_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  anchor_multiple: number;
  anchor_peers: number;
  anchor_source: 'category' | 'global';
  momentum_multiplier: number;
  maturity_multiplier: number;
  reach_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the anchors and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_anchor: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The middle value of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * The comparable anchors: what the market pays for a unit of TVL, read off the snapshot's own
 * live-token protocols. A live comp counts when it records both a market cap and a TVL; its ratio is
 * winsorised to the model's [ratio_floor, ratio_cap] so a single 400x outlier cannot bend a whole
 * category. A category's anchor is its own median ratio shrunk toward the global median by the comp
 * count (prior weight shrink_prior); a category with fewer than min_comps live comps, or none, takes
 * the global median outright. Returns the global median and one anchor per category.
 */
export function comparableAnchor(snapshot: Snapshot, model: ModelConstants = MODEL): { global: number; global_peers: number; byCategory: Map<string, { anchor: number; peers: number; source: 'category' | 'global' }> } {
  const ratiosByCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = Math.min(model.ratio_cap, Math.max(model.ratio_floor, p.mcap_usd / p.tvl_usd));
    all.push(ratio);
    const key = p.category ?? '';
    const list = ratiosByCategory.get(key);
    if (list === undefined) ratiosByCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const global = all.length > 0 ? median(all) : 0.25;
  const byCategory = new Map<string, { anchor: number; peers: number; source: 'category' | 'global' }>();
  for (const [category, ratios] of ratiosByCategory) {
    const peers = ratios.length;
    if (peers >= model.min_comps) {
      const own = median(ratios);
      const anchor = (peers * own + model.shrink_prior * global) / (peers + model.shrink_prior);
      byCategory.set(category, { anchor, peers, source: 'category' });
    } else {
      // Too few comps to trust: the anchor is the global median and says so, with the global count.
      byCategory.set(category, { anchor: global, peers: all.length, source: 'global' });
    }
  }
  return { global, global_peers: all.length, byCategory };
}

/** One protocol's anchor: its category's shrunk median, or the global median when it has no comps. */
function anchorFor(anchors: { global: number; global_peers: number; byCategory: Map<string, { anchor: number; peers: number; source: 'category' | 'global' }> }, category: string | null): { anchor: number; peers: number; source: 'category' | 'global' } {
  const found = anchors.byCategory.get(category ?? '');
  return found === undefined ? { anchor: anchors.global, peers: anchors.global_peers, source: 'global' } : found;
}

/** The four factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  anchors: { global: number; global_peers: number; byCategory: Map<string, { anchor: number; peers: number; source: 'category' | 'global' }> },
  model: ModelConstants,
): { implied: number; anchor: number; peers: number; source: 'category' | 'global'; momentumPct: number; momentumMult: number; maturityMult: number; reachMult: number; age: number | null } {
  const { anchor, peers, source } = anchorFor(anchors, protocol.category);
  const age = ageDays(asOf, protocol.listed_at);
  const momentumPct = Math.min(model.momentum_cap, Math.max(model.momentum_floor, finite(protocol.change_7d, 0)));
  const momentumMult = 1 + (momentumPct / 100) * model.momentum_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const extraChains = Math.min(Math.max(protocol.chains.length - 1, 0), model.reach_max_extra_chains);
  const reachMult = 1 + model.reach_per_chain * extraChains;
  // The implied value is computed from the rounded factors the board publishes, so the dashboard
  // recomputes the very same number from the row it shows: the page and board.json cannot drift.
  const implied = Math.max(1, Math.round(protocol.tvl_usd * round4(anchor) * round4(momentumMult) * round4(maturityMult) * round4(reachMult)));
  return { implied, anchor: round4(anchor), peers, source, momentumPct, momentumMult: round4(momentumMult), maturityMult: round4(maturityMult), reachMult: round4(reachMult), age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const watchlist = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a
  // replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const anchors = comparableAnchor(snapshot, model);
  const scored = [...chosen.values()].map((p) => ({ p, ...impliedValue(p, snapshot.as_of, anchors, model) }));
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    on_watchlist: watchlist.has(s.p.slug),
    implied_value_usd: s.implied,
    model: {
      anchor_multiple: round4(s.anchor),
      anchor_peers: s.peers,
      anchor_source: s.source,
      momentum_pct: s.momentumPct,
      momentum_multiplier: round4(s.momentumMult),
      maturity_multiplier: round4(s.maturityMult),
      reach_multiplier: round4(s.reachMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A second chain to spread activity over, when the protocol runs on more than one. */
function secondChainOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 500;
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 250_000_000) return 150;
  if (p.tvl_usd >= 50_000_000) return 100;
  return 50;
}

/** A realistic gas figure for one on-chain action on the protocol's first chain. */
function gasFor(chain: string): string {
  return chain === 'Ethereum' ? 'about $6-12 of gas on Ethereum' : 'about $0.10-2 of gas on a low-fee chain';
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  if (age < 730) return 30;
  return 21;
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and leave the deposit earning in its main market.`;
  if (c.includes('dex')) return `Add $${capital} of liquidity to ${name}'s deepest USDC pair on ${chain} and keep the LP position open.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c === 'farm') return `Deposit $${capital} into ${name}'s main vault on ${chain} and keep the vault shares in the farm wallet.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC from Ethereum to ${chain} through ${name}, then use the bridged funds in one app on the far side.`;
  if (c.includes('restak')) return `Restake $${capital} of liquid staking tokens through ${name} on ${chain} and hold the restaked position.`;
  if (c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the staking receipt.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${name} and trade one small contract a week to stay active.`;
  if (c.includes('basis')) return `Open a $${capital} delta-neutral basis position through ${name} on ${chain}: long the asset, short the matching perpetual.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position in ${name}'s most liquid market, then hold it to settlement.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} curated vault on ${chain} and keep the shares for the full hold.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s tokenised real-world-asset product on ${chain} and hold it in the farm wallet.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and keep it unspent.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} for one 90-day policy period and keep the policy NFT.`;
  if (c.includes('chain')) return `Bridge $${capital} to ${name}'s chain, then make one swap and one contract interaction a week in its own apps.`;
  if (c.includes('payment') || c.includes('card')) return `Fund $${capital} and route one real payment a week through ${name} for the full hold.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s main index product on ${chain} and hold the index token.`;
  if (c.includes('privacy')) return `Deposit $${capital} into ${name} on ${chain} and make one shielded transfer a week.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open for the full hold.`;
}

/** The category's second, diversifying action: a second product surface of the same protocol. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const half = Math.max(25, Math.round(capital / 2));
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow about $${half} against that deposit and redeposit it once, so the wallet shows both supply and borrow history.`;
  if (c.includes('dex')) return `Make two swaps of about $${half} each way through ${name}'s own interface on ${chain}, a week apart.`;
  if (c.includes('bridge')) return `Bridge a second $${half} back the other way a week later, so the wallet has round-trip bridge history.`;
  if (c.includes('staking') || c.includes('restak')) return `Unstake and restake about $${half} once, mid-hold, so the wallet shows a full staking lifecycle.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options')) return `Close the first contract and open a second one a week later, keeping total margin near $${capital}.`;
  if (c.includes('yield') || c.includes('farm') || c.includes('curator') || c.includes('allocator')) return `Split a second $${half} into a different ${name} vault or strategy on ${chain} in week two.`;
  return `Repeat the core action once with about $${half} in week two, so the wallet's history spans more than one session.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * Gas follows the first chain: Ethereum-priced actions cost dollars, low-fee chains cost cents.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const second = secondChainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const weekly = chain === 'Ethereum' ? 'about $5 of gas a week' : 'about $1 of gas a week';
  return [
    {
      text: `Set up one fresh wallet for ${p.name} alone, fund it from an exchange, and keep its seed phrase on paper, offline.`,
      cost: 'the withdrawal fee only, usually under $3',
      time: '10 minutes, once',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital plus ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, capital, chain),
      cost: `about $${Math.max(25, Math.round(capital / 2))} more capital plus ${gas}`,
      time: '10 minutes, in week two',
    },
    {
      text: second !== null
        ? `Repeat one qualifying action a week, alternating between ${chain} and ${second}, so the activity is not a single burst.`
        : `Repeat one qualifying action a week on ${chain}, such as a deposit, a swap or a claim of rewards, so the activity is not a single burst.`,
      cost: weekly,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days without dropping the balance to zero, so the wallet appears in several weekly snapshots.`,
      cost: `the $${capital} stays in the position for the hold`,
      time: `${hold} days`,
    },
    {
      text: `Check the protocol's own points or rewards page once a week, claim only from the link it publishes, and log every transaction with its date in a farm log.`,
      cost: 'nothing to check, and never pay anyone to claim',
      time: '5 minutes a week',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    on_watchlist: row.on_watchlist,
    implied_value_usd: row.implied_value_usd,
    anchor_multiple: row.model.anchor_multiple,
    anchor_peers: row.model.anchor_peers,
    anchor_source: row.model.anchor_source,
    momentum_multiplier: row.model.momentum_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    reach_multiplier: row.model.reach_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const anchors = comparableAnchor(snapshot, model);
  const early = board.filter((r) => !r.on_watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_anchor: round4(anchors.global),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
