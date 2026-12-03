// The dashboard's data script, shared by the build and the screenshot tool so both render the same
// bytes. Rows are positional to keep the page's own source inside its 64 KB cap; the farm plan is
// rebuilt in the page from the same record rather than shipped twice.
import type { Radar } from './model.ts';

export function compactRadar(r: Radar): string {
  const rows = r.rows.map((x) => [
    x.rank,
    x.slug,
    x.name,
    x.category,
    x.chains[0] ?? '',
    x.tvl_usd,
    x.change_7d === null ? null : Math.round(x.change_7d * 100) / 100,
    x.age_years,
    x.launch_value_usd,
    x.odds,
    x.implied_value_usd,
    x.verdict,
    x.rank_low,
    x.rank_high,
    x.watchlist ? 1 : 0,
    x.listed_at,
    x.implied_p10_usd ?? 0,
    x.implied_p25_usd ?? 0,
    x.implied_p75_usd ?? 0,
    x.implied_p90_usd ?? 0,
    x.farm_steps,
    x.local_adjust,
  ]);
  const data = {
    as_of: r.as_of,
    floor_usd: r.floor_usd,
    checksum: r.checksum,
    lanes: r.lanes,
    model: r.model,
    total_implied_usd: r.total_implied_usd,
    live: r.live.map((p) => [p.slug, p.name, p.category, p.tvl_usd, p.mcap_usd, p.growth]),
    rows,
  };
  return `window.RADAR=${JSON.stringify(data)};\n`;
}
