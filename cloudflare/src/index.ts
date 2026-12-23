/**
 * JeeraQuant AI — Cloudflare Worker
 * Serves the static Next.js frontend via Workers Static Assets,
 * provides the full /api/* surface backed by D1, and runs a daily
 * scheduled sync (18:30 IST / 13:00 UTC) for Data.gov.in + Open-Meteo.
 */

const DATAGOV_API_URL =
  "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070";
const OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";

const TARGET_STATES = ["Gujarat", "Rajasthan"];
const COMMODITY_QUERIES = ["Cummin Seed(Jeera)", "Cumin Seed", "Jeera"];
const PAGE_LIMIT = 250;
const MAX_PAGES_PER_STATE = 8;

const MARKET_ALIASES: Record<string, string> = {
  unjha: "unjha",
  rajkot: "rajkot",
  gondal: "gondal",
  jodhpur: "jodhpur",
  nagaur: "nagaur",
  "merta city": "merta_city",
  mertacity: "merta_city",
  merta: "merta_city",
  merta_city: "merta_city",
};

const WEATHER_REGIONS: Record<string, { lat: number; lon: number }> = {
  gujarat_north: { lat: 23.8042, lon: 72.3965 },
  rajasthan_west: { lat: 26.5, lon: 73.2 },
};

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const ALLOWED_TABLES = new Set([
  "mandi_prices",
  "futures_daily_prices",
  "weather_daily",
  "crop_production",
  "export_statistics",
  "markets",
  "model_registry",
]);

const TOP_FEATURES = [
  { name: "price_lag_1", importance: 0.285, category: "Price Lags", description: "Previous day modal price" },
  { name: "price_rolling_mean_7", importance: 0.162, category: "Rolling Momentum", description: "7-day moving average" },
  { name: "arrivals_rolling_mean_30", importance: 0.118, category: "Supply Cycles", description: "30-day cumulative mandi arrivals" },
  { name: "futures_spot_basis", importance: 0.094, category: "Futures Basis", description: "NCDEX front-month basis spread" },
  { name: "sin_day_of_year", importance: 0.081, category: "Seasonality", description: "Agricultural calendar cyclical encoding" },
  { name: "rainfall_cumulative_90", importance: 0.065, category: "Agroclimatology", description: "90-day growing season rainfall in Gujarat" },
  { name: "is_peak_arrivals", importance: 0.054, category: "Seasonality", description: "Post-harvest peak supply window (Mar-May)" },
  { name: "heat_stress_count_30", importance: 0.048, category: "Agroclimatology", description: "Days exceeding 36°C during grain filling" },
  { name: "export_quantity_tonnes", importance: 0.042, category: "Macro Trade", description: "Spices Board monthly export momentum" },
  { name: "open_interest_diff_7", importance: 0.031, category: "Futures Basis", description: "Weekly open interest buildup on NCDEX" },
];

type JsonValue = Record<string, unknown> | unknown[];

function jsonResponse(data: JsonValue, status = 200, cacheSeconds = 0): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 && cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : "no-store",
    },
  });
}

function logEvent(level: "info" | "error", message: string, extra?: Record<string, unknown>): void {
  const line = JSON.stringify({ level, message, timestamp: new Date().toISOString(), ...extra });
  if (level === "error") console.error(line);
  else console.log(line);
}

function round(n: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function todayIST(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function linearInterp(x: number, xs: number[], ys: number[]): number {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  for (let i = 0; i < xs.length - 1; i++) {
    if (x >= xs[i] && x <= xs[i + 1]) {
      const span = xs[i + 1] - xs[i] || 1;
      return ys[i] + ((x - xs[i]) / span) * (ys[i + 1] - ys[i]);
    }
  }
  return ys[ys.length - 1];
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isJeeraCommodity(name: string): boolean {
  const c = name.trim().toLowerCase();
  return c.includes("jeera") || c.includes("cummin") || c.includes("cumin");
}

function mapMarketId(name: string): string | null {
  const raw = name.trim().toLowerCase();
  if (!raw) return null;
  if (MARKET_ALIASES[raw]) return MARKET_ALIASES[raw];
  const cleaned = raw
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\b(apmc|mandi|yard|market)\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (MARKET_ALIASES[cleaned]) return MARKET_ALIASES[cleaned];
  for (const [alias, id] of Object.entries(MARKET_ALIASES)) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${escaped}\\b`).test(cleaned)) return id;
  }
  return null;
}

function parseArrivalDate(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const dmy = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  const ymd = s.match(/^(\d{4})[/-](\d{2})[/-](\d{2})/);
  if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  return null;
}

function computeMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function readSecretKey(env: Env): string {
  if ("DATAGOV_API_KEY" in env) {
    const val = (env as Env & { DATAGOV_API_KEY?: string }).DATAGOV_API_KEY;
    return typeof val === "string" ? val.trim() : "";
  }
  return "";
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 15000): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": "JeeraQuant-AI/1.0 (Cloudflare Worker)" },
      signal: controller.signal,
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} from ${new URL(url).hostname}`);
    }
    return (await resp.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDataGovState(state: string, apiKey: string): Promise<Record<string, unknown>[]> {
  const collected: Record<string, unknown>[] = [];

  // Fast path: targeted queries (strictly filtered because Data.gov.in tokenizes on whitespace)
  for (const comm of COMMODITY_QUERIES) {
    const u = new URL(DATAGOV_API_URL);
    u.searchParams.set("api-key", apiKey);
    u.searchParams.set("format", "json");
    u.searchParams.set("limit", String(PAGE_LIMIT));
    u.searchParams.set("offset", "0");
    u.searchParams.set("filters[state]", state);
    u.searchParams.set("filters[commodity]", comm);

    const payload = await fetchJsonWithTimeout(u.toString());
    if (!Array.isArray(payload.records)) {
      throw new Error(String(payload.message ?? payload.error ?? "Unexpected Data.gov.in response"));
    }
    for (const r of payload.records as Record<string, unknown>[]) {
      if (isJeeraCommodity(String(r.commodity ?? ""))) {
        collected.push(r);
      }
    }
  }

  if (collected.length > 0) return collected;

  // Fallback: paginate state rows to catch spelling variants
  for (let page = 0; page < MAX_PAGES_PER_STATE; page++) {
    const u = new URL(DATAGOV_API_URL);
    u.searchParams.set("api-key", apiKey);
    u.searchParams.set("format", "json");
    u.searchParams.set("limit", String(PAGE_LIMIT));
    u.searchParams.set("offset", String(page * PAGE_LIMIT));
    u.searchParams.set("filters[state]", state);

    const payload = await fetchJsonWithTimeout(u.toString());
    if (!Array.isArray(payload.records)) {
      throw new Error(String(payload.message ?? payload.error ?? "Unexpected Data.gov.in response"));
    }
    const recs = payload.records as Record<string, unknown>[];
    if (recs.length === 0) break;
    for (const r of recs) {
      if (isJeeraCommodity(String(r.commodity ?? ""))) {
        collected.push(r);
      }
    }
    if (recs.length < PAGE_LIMIT) break;
  }

  return collected;
}

interface NormalizedPrice {
  id: string;
  market_id: string;
  trade_date: string;
  modal_price: number;
  min_price: number;
  max_price: number;
  source_record_id: string;
}

function normalizeDataGovRecords(raw: Record<string, unknown>[]): NormalizedPrice[] {
  const grouped = new Map<string, { modal: number; min: number; max: number; grade: string }[]>();

  for (const row of raw) {
    if (!isJeeraCommodity(String(row.commodity ?? ""))) continue;
    const marketId = mapMarketId(String(row.market ?? ""));
    if (!marketId) continue;
    const tradeDate = parseArrivalDate(row.arrival_date);
    if (!tradeDate) continue;

    const modal = Number(row.modal_price ?? 0);
    let min = Number(row.min_price ?? 0);
    let max = Number(row.max_price ?? 0);
    if (!Number.isFinite(modal) || modal <= 0) continue;
    if (!Number.isFinite(min) || min <= 0) min = modal;
    if (!Number.isFinite(max) || max <= 0) max = modal;
    if (min > max) [min, max] = [max, min];

    const key = `${marketId}|${tradeDate}`;
    const list = grouped.get(key) ?? [];
    list.push({
      modal,
      min,
      max,
      grade: String(row.grade ?? "").trim().toUpperCase(),
    });
    grouped.set(key, list);
  }

  const out: NormalizedPrice[] = [];
  for (const [key, entries] of grouped.entries()) {
    const [market_id, trade_date] = key.split("|");
    const faq = entries.filter((e) => e.grade === "FAQ");
    const chosen = faq.length > 0 ? faq : entries;

    const modal_price = round(computeMedian(chosen.map((e) => e.modal)), 2);
    const min_price = round(Math.min(modal_price, ...chosen.map((e) => e.min)), 2);
    const max_price = round(Math.max(modal_price, ...chosen.map((e) => e.max)), 2);
    const compactDate = trade_date.replace(/-/g, "");

    out.push({
      id: `AGM_${market_id}_${compactDate}`,
      market_id,
      trade_date,
      modal_price,
      min_price,
      max_price,
      source_record_id: `DGOV_${market_id}_${compactDate}`,
    });
  }

  return out.sort((a, b) => a.trade_date.localeCompare(b.trade_date) || a.market_id.localeCompare(b.market_id));
}

async function runDailySync(env: Env): Promise<Record<string, unknown>> {
  const ranAt = new Date().toISOString();
  const today = todayIST();
  const apiKey = readSecretKey(env);

  let datagovResult: Record<string, unknown>;
  if (!apiKey) {
    datagovResult = {
      status: "SKIPPED",
      provider: "DATA_GOV_IN",
      reason: "DATAGOV_API_KEY secret is not configured on this Worker.",
      records_inserted: 0,
    };
  } else {
    const startedAt = new Date().toISOString();
    try {
      const allRaw: Record<string, unknown>[] = [];
      for (const state of TARGET_STATES) {
        const rows = await fetchDataGovState(state, apiKey);
        allRaw.push(...rows);
      }

      const normalized = normalizeDataGovRecords(allRaw);
      if (normalized.length > 0) {
        const stmts = normalized.map((r) =>
          env.DB.prepare(
            `INSERT INTO mandi_prices (
              id, market_id, commodity_id, trade_date, modal_price, min_price, max_price,
              arrival_quantity, arrival_unit, source_name, source_record_id, quality_status, is_interpolated
            ) VALUES (?, ?, 'jeera', ?, ?, ?, ?, 0, 'quintal', 'DATA_GOV_IN', ?, 'VERIFIED', 0)
            ON CONFLICT(id) DO UPDATE SET
              modal_price = excluded.modal_price,
              min_price = excluded.min_price,
              max_price = excluded.max_price,
              source_name = excluded.source_name,
              source_record_id = excluded.source_record_id,
              arrival_quantity = CASE
                WHEN excluded.arrival_quantity > 0 THEN excluded.arrival_quantity
                ELSE mandi_prices.arrival_quantity
              END`
          ).bind(
            r.id,
            r.market_id,
            r.trade_date,
            r.modal_price,
            r.min_price,
            r.max_price,
            r.source_record_id
          )
        );
        await env.DB.batch(stmts);
      }

      const syncId = `SYNC_DGOV_${crypto.randomUUID().slice(0, 12)}`;
      const completedAt = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO source_sync_history (
          id, source_name, sync_started_at, sync_completed_at, status, records_added, records_updated, freshness_timestamp
        ) VALUES (?, 'DATA_GOV_IN', ?, ?, 'SUCCESS', ?, 0, ?)`
      ).bind(syncId, startedAt, completedAt, normalized.length, completedAt).run();

      datagovResult = {
        status: "SUCCESS",
        provider: "DATA_GOV_IN",
        raw_matched: allRaw.length,
        records_inserted: normalized.length,
        latest_date: normalized.length > 0 ? normalized[normalized.length - 1].trade_date : null,
        markets_updated: [...new Set(normalized.map((r) => r.market_id))],
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const syncId = `SYNC_DGOV_${crypto.randomUUID().slice(0, 12)}`;
      await env.DB.prepare(
        `INSERT INTO source_sync_history (
          id, source_name, sync_started_at, sync_completed_at, status, records_added, records_updated, error_message
        ) VALUES (?, 'DATA_GOV_IN', ?, ?, 'FAILED', 0, 0, ?)`
      ).bind(syncId, startedAt, new Date().toISOString(), msg).run();
      logEvent("error", "datagov sync failed", { error: msg });
      datagovResult = { status: "ERROR", provider: "DATA_GOV_IN", error: msg, records_inserted: 0 };
    }
  }

  let openMeteoResult: Record<string, unknown>;
  try {
    const latestRow = await env.DB.prepare(
      `SELECT MAX(observation_date) AS max_date FROM weather_daily WHERE source_name = 'OPEN_METEO'`
    ).first<{ max_date: string | null }>();
    const lastObs = latestRow?.max_date ?? "2026-01-01";
    const startDate = addDays(lastObs, 1);

    if (startDate <= today) {
      let inserted = 0;
      for (const [regionId, coords] of Object.entries(WEATHER_REGIONS)) {
        const u = new URL(OPEN_METEO_ARCHIVE_URL);
        u.searchParams.set("latitude", String(coords.lat));
        u.searchParams.set("longitude", String(coords.lon));
        u.searchParams.set("start_date", startDate);
        u.searchParams.set("end_date", today);
        u.searchParams.set(
          "daily",
          "temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum,relative_humidity_2m_mean"
        );
        u.searchParams.set("timezone", "Asia/Kolkata");

        const payload = await fetchJsonWithTimeout(u.toString(), 20000);
        const daily = (payload.daily ?? {}) as Record<string, (number | string | null)[]>;
        const dates = (daily.time ?? []) as string[];
        if (dates.length === 0) continue;

        const stmts = dates.map((d, i) => {
          const tMean = daily.temperature_2m_mean?.[i] ?? null;
          const tMax = daily.temperature_2m_max?.[i] ?? null;
          const tMin = daily.temperature_2m_min?.[i] ?? null;
          const precip = daily.precipitation_sum?.[i] ?? 0;
          const rh = daily.relative_humidity_2m_mean?.[i] ?? null;
          const heatStress = typeof tMax === "number" && tMax >= 36 ? 1 : 0;
          return env.DB.prepare(
            `INSERT OR IGNORE INTO weather_daily (
              id, region_id, observation_date, temp_mean, temp_max, temp_min,
              rainfall_mm, humidity_pct, solar_radiation, heat_stress_flag, source_name
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'OPEN_METEO')`
          ).bind(`OM_${regionId}_${d}`, regionId, d, tMean, tMax, tMin, precip, rh, heatStress);
        });
        // D1 batch handles up to hundreds of statements cleanly
        await env.DB.batch(stmts);
        inserted += stmts.length;
      }
      openMeteoResult = { status: "SUCCESS", records_inserted: inserted, start_date: startDate, end_date: today };
    } else {
      openMeteoResult = { status: "UP_TO_DATE", records_inserted: 0, end_date: lastObs };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logEvent("error", "open_meteo sync failed", { error: msg });
    openMeteoResult = { status: "ERROR", error: msg, records_inserted: 0 };
  }

  return { ran_at: ranAt, datagov: datagovResult, open_meteo: openMeteoResult };
}

async function getLatestForecast(env: Env, marketId: string) {
  const mkt = marketId.toLowerCase();
  const run = await env.DB.prepare(
    `SELECT run_id, model_id, generated_at, forecast_origin, target_market, ensemble_weights_json
     FROM forecast_runs
     WHERE target_market = ?
     ORDER BY generated_at DESC
     LIMIT 1`
  ).bind(mkt).first<{
    run_id: string;
    model_id: string;
    generated_at: string;
    forecast_origin: string;
    target_market: string;
    ensemble_weights_json: string;
  }>();

  if (!run) {
    return {
      forecast_run_id: "NONE",
      target_market: mkt,
      forecast_origin: todayIST(),
      current_price: 0,
      tomorrow: null,
      horizons: {},
      daily_trajectory: [],
      model_weights: {},
      scenarios: {},
      top_features: TOP_FEATURES,
    };
  }

  const originDt = String(run.forecast_origin).slice(0, 10);
  const weights = parseJsonSafe<Record<string, number>>(run.ensemble_weights_json, {});

  const latestPriceRow = await env.DB.prepare(
    `SELECT modal_price FROM mandi_prices WHERE market_id = ? ORDER BY trade_date DESC LIMIT 1`
  ).bind(mkt).first<{ modal_price: number }>();
  const currentPrice = Number(latestPriceRow?.modal_price ?? 0);

  const fvRes = await env.DB.prepare(
    `SELECT horizon_days, target_date, predicted_price, p10, p50, p90, expected_pct_change, expected_direction
     FROM forecast_values
     WHERE forecast_run_id = ?
     ORDER BY horizon_days ASC`
  ).bind(run.run_id).all<{
    horizon_days: number;
    target_date: string;
    predicted_price: number;
    p10: number;
    p50: number;
    p90: number;
  }>();

  const horizons: Record<string, Record<string, unknown>> = {};
  const anchorDays: number[] = [0];
  const anchorPrices: number[] = [currentPrice];
  const anchorP10: number[] = [currentPrice];
  const anchorP90: number[] = [currentPrice];

  for (const row of fvRes.results) {
    const h = Number(row.horizon_days);
    const predP = Number(row.predicted_price);
    const p10 = Number(row.p10);
    const p90 = Number(row.p90);
    const dynPct = currentPrice > 0 ? round(((predP - currentPrice) / currentPrice) * 100, 2) : 0;
    const dynDir = dynPct > 0.4 ? "INCREASE" : dynPct < -0.4 ? "DECREASE" : "STABLE";

    horizons[String(h)] = {
      horizon_days: h,
      target_date: String(row.target_date).slice(0, 10),
      predicted_price: predP,
      p10,
      p50: predP,
      p90,
      expected_pct_change: dynPct,
      expected_direction: dynDir,
      direction: dynDir,
    };

    anchorDays.push(h);
    anchorPrices.push(predP);
    anchorP10.push(p10);
    anchorP90.push(p90);
  }

  const dailyTrajectory = [];
  for (let d = 1; d <= 90; d++) {
    dailyTrajectory.push({
      day: d,
      date: addDays(originDt, d),
      predicted_price: round(linearInterp(d, anchorDays, anchorPrices), 2),
      p10: round(linearInterp(d, anchorDays, anchorP10), 2),
      p90: round(linearInterp(d, anchorDays, anchorP90), 2),
    });
  }

  const scenRes = await env.DB.prepare(
    `SELECT scenario_name, horizon_days, scenario_price
     FROM forecast_scenarios
     WHERE forecast_run_id = ?
     ORDER BY scenario_name, horizon_days ASC`
  ).bind(run.run_id).all<{ scenario_name: string; horizon_days: number; scenario_price: number }>();

  const scenarios: Record<string, Record<string, number>> = {};
  for (const r of scenRes.results) {
    if (!scenarios[r.scenario_name]) scenarios[r.scenario_name] = {};
    scenarios[r.scenario_name][String(r.horizon_days)] = Number(r.scenario_price);
  }

  const tomorrow = horizons["1"] ?? (dailyTrajectory[0]
    ? {
        horizon_days: 1,
        target_date: dailyTrajectory[0].date,
        predicted_price: dailyTrajectory[0].predicted_price,
        p10: dailyTrajectory[0].p10,
        p50: dailyTrajectory[0].predicted_price,
        p90: dailyTrajectory[0].p90,
        expected_pct_change: currentPrice > 0 ? round(((dailyTrajectory[0].predicted_price - currentPrice) / currentPrice) * 100, 2) : 0,
        expected_direction: "STABLE",
        direction: "STABLE",
      }
    : null);

  return {
    forecast_run_id: run.run_id,
    target_market: mkt,
    forecast_origin: originDt,
    current_price: currentPrice,
    tomorrow,
    horizons,
    daily_trajectory: dailyTrajectory,
    model_weights: weights,
    scenarios,
    top_features: TOP_FEATURES,
  };
}

function buildScenarios(
  horizons: Record<string, Record<string, unknown>>,
  rainfallPct: number,
  arrivalPct: number,
  exportPct: number
) {
  const keys = Object.keys(horizons).map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  const out: Record<string, Record<string, number>> = {
    BASE: {},
    HIGH_SUPPLY: {},
    LOW_SUPPLY: {},
    ADVERSE_WEATHER: {},
    STRONG_EXPORT: {},
    USER_CUSTOM: {},
  };

  for (const h of keys) {
    const baseP = Number(horizons[String(h)]?.predicted_price ?? 0);
    const scale = h / 90.0;
    out.BASE[String(h)] = round(baseP, 2);
    out.HIGH_SUPPLY[String(h)] = round(baseP * (1 - 0.06 * scale), 2);
    out.LOW_SUPPLY[String(h)] = round(baseP * (1 + 0.09 * scale), 2);
    out.ADVERSE_WEATHER[String(h)] = round(baseP * (1 + 0.12 * scale), 2);
    out.STRONG_EXPORT[String(h)] = round(baseP * (1 + 0.07 * scale), 2);
    const customShift = (-0.003 * arrivalPct + 0.004 * exportPct + 0.002 * Math.abs(rainfallPct)) * scale;
    out.USER_CUSTOM[String(h)] = round(baseP * (1 + customShift), 2);
  }
  return out;
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Health & status
  if (path === "/api/health" && method === "GET") {
    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS c FROM mandi_prices`).first<{ c: number }>();
    return jsonResponse({
      status: "healthy",
      product: "JeeraQuant AI",
      version: "1.0.0",
      timestamp: new Date().toISOString(),
      database: { status: "connected", engine: "Cloudflare D1", mandi_records: countRow?.c ?? 0 },
      hardware: {
        platform: "Cloudflare Workers",
        cpu_cores: 0,
        memory_total_gb: 0,
        memory_available_gb: 0,
        memory_usage_pct: 0,
        acceleration: "Global Edge Runtime",
      },
    });
  }

  if (path === "/api/system/status" && method === "GET") {
    const latestDate = await env.DB.prepare(`SELECT MAX(trade_date) AS d FROM mandi_prices`).first<{ d: string | null }>();
    const activeModel = await env.DB.prepare(
      `SELECT model_id, algorithm, trained_at FROM model_registry WHERE status = 'ACTIVE' ORDER BY trained_at DESC LIMIT 1`
    ).first<{ model_id: string; algorithm: string; trained_at: string }>();
    const latestFc = await env.DB.prepare(
      `SELECT run_id, generated_at FROM forecast_runs ORDER BY generated_at DESC LIMIT 1`
    ).first<{ run_id: string; generated_at: string }>();

    return jsonResponse({
      status: "ONLINE",
      primary_market: "Unjha (Benchmark)",
      data_freshness: latestDate?.d ? String(latestDate.d).slice(0, 10) : "No data",
      active_model: activeModel ?? null,
      latest_forecast: latestFc ?? null,
    });
  }

  // Markets & prices
  if (path === "/api/markets" && method === "GET") {
    const res = await env.DB.prepare(
      `SELECT market_id, name, state, state_code, district, is_primary_benchmark, market_type, latitude, longitude
       FROM markets ORDER BY is_primary_benchmark DESC, name ASC`
    ).all();
    return jsonResponse(res.results);
  }

  if (path === "/api/prices/latest" && method === "GET") {
    const marketId = (url.searchParams.get("market_id") ?? "unjha").toLowerCase();
    const res = await env.DB.prepare(
      `SELECT trade_date, modal_price, min_price, max_price, arrival_quantity
       FROM mandi_prices WHERE market_id = ? ORDER BY trade_date DESC LIMIT 2`
    ).bind(marketId).all<{
      trade_date: string;
      modal_price: number;
      min_price: number | null;
      max_price: number | null;
      arrival_quantity: number | null;
    }>();

    if (res.results.length === 0) {
      return jsonResponse({
        market_id: marketId,
        market_name: marketId,
        trade_date: todayIST(),
        modal_price: 0,
        prev_modal_price: null,
        change_inr: 0,
        change_pct: 0,
        min_price: null,
        max_price: null,
        arrival_quantity: 0,
        currency: "INR",
        unit: "quintal",
      });
    }

    const curr = res.results[0];
    const prev = res.results[1] ?? curr;
    const changeInr = round(curr.modal_price - prev.modal_price, 2);
    const changePct = prev.modal_price > 0 ? round((changeInr / prev.modal_price) * 100, 2) : 0;
    const mInfo = await env.DB.prepare(`SELECT name FROM markets WHERE market_id = ?`).bind(marketId).first<{ name: string }>();

    return jsonResponse({
      market_id: marketId,
      market_name: mInfo?.name ?? marketId,
      trade_date: String(curr.trade_date).slice(0, 10),
      modal_price: Number(curr.modal_price),
      prev_modal_price: Number(prev.modal_price),
      change_inr: changeInr,
      change_pct: changePct,
      min_price: curr.min_price !== null ? Number(curr.min_price) : null,
      max_price: curr.max_price !== null ? Number(curr.max_price) : null,
      arrival_quantity: Number(curr.arrival_quantity ?? 0),
      currency: "INR",
      unit: "quintal",
    });
  }

  if (path === "/api/prices/historical" && method === "GET") {
    const marketId = (url.searchParams.get("market_id") ?? "unjha").toLowerCase();
    const startDate = url.searchParams.get("start_date");
    const endDate = url.searchParams.get("end_date");
    const limitParam = url.searchParams.get("limit");
    const limit = limitParam ? Math.max(1, Math.min(5000, Number(limitParam) || 0)) : 0;

    const clauses = ["market_id = ?"];
    const binds: (string | number)[] = [marketId];
    if (startDate) {
      clauses.push("trade_date >= ?");
      binds.push(startDate);
    }
    if (endDate) {
      clauses.push("trade_date <= ?");
      binds.push(endDate);
    }
    const where = clauses.join(" AND ");

    let sql: string;
    if (limit > 0) {
      sql = `SELECT trade_date, modal_price, min_price, max_price, arrival_quantity, source_name
             FROM (
               SELECT trade_date, modal_price, min_price, max_price, arrival_quantity, source_name
               FROM mandi_prices WHERE ${where} ORDER BY trade_date DESC LIMIT ?
             ) ORDER BY trade_date ASC`;
      binds.push(limit);
    } else {
      sql = `SELECT trade_date, modal_price, min_price, max_price, arrival_quantity, source_name
             FROM mandi_prices WHERE ${where} ORDER BY trade_date ASC`;
    }

    const res = await env.DB.prepare(sql).bind(...binds).all();
    return jsonResponse(res.results, 200, 60);
  }

  if (path === "/api/market-intelligence" && method === "GET") {
    const latestAll = await env.DB.prepare(
      `SELECT m.name AS market_name, m.market_id, p.trade_date, p.modal_price, p.arrival_quantity
       FROM mandi_prices p
       JOIN markets m ON p.market_id = m.market_id
       JOIN (SELECT market_id, MAX(trade_date) AS max_d FROM mandi_prices GROUP BY market_id) lm
         ON p.market_id = lm.market_id AND p.trade_date = lm.max_d
       ORDER BY p.modal_price DESC`
    ).all<{ market_name: string; market_id: string; trade_date: string; modal_price: number; arrival_quantity: number }>();

    const unjha = latestAll.results.find((r) => r.market_id === "unjha");
    const unjhaPrice = Number(unjha?.modal_price ?? 0);
    const latestMarkets = latestAll.results.map((r) => ({
      ...r,
      spread_vs_unjha: round(Number(r.modal_price) - unjhaPrice, 2),
    }));

    const seasonality = await env.DB.prepare(
      `SELECT CAST(strftime('%m', trade_date) AS INTEGER) AS month_num,
              ROUND(AVG(modal_price), 2) AS avg_price,
              ROUND(AVG(arrival_quantity), 1) AS avg_arrivals
       FROM mandi_prices
       WHERE market_id = 'unjha'
       GROUP BY month_num
       ORDER BY month_num ASC`
    ).all<{ month_num: number; avg_price: number; avg_arrivals: number }>();

    const yoy = await env.DB.prepare(
      `SELECT CAST(strftime('%Y', trade_date) AS INTEGER) AS year_num,
              ROUND(MIN(modal_price), 2) AS min_price,
              ROUND(AVG(modal_price), 2) AS avg_price,
              ROUND(MAX(modal_price), 2) AS max_price
       FROM mandi_prices
       WHERE market_id = 'unjha'
       GROUP BY year_num
       ORDER BY year_num ASC`
    ).all();

    return jsonResponse({
      latest_markets: latestMarkets,
      seasonality_monthly: seasonality.results.map((s) => ({
        ...s,
        month_name: MONTH_NAMES[Math.max(0, Math.min(11, s.month_num - 1))],
      })),
      yoy_trends: yoy.results,
    });
  }

  // Forecasts & scenarios
  if (path === "/api/forecasts/latest" && method === "GET") {
    const marketId = url.searchParams.get("market_id") ?? "unjha";
    return jsonResponse(await getLatestForecast(env, marketId));
  }

  if (path === "/api/forecasts/history" && method === "GET") {
    const marketId = (url.searchParams.get("market_id") ?? "unjha").toLowerCase();
    const res = await env.DB.prepare(
      `SELECT run_id, model_id, generated_at, forecast_origin, target_market
       FROM forecast_runs WHERE target_market = ? ORDER BY generated_at DESC`
    ).bind(marketId).all();
    return jsonResponse(res.results);
  }

  if (path === "/api/forecasts/scenario" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const marketId = String(body.target_market ?? "unjha");
    const rainfall = Number(body.rainfall_pct_delta ?? 0);
    const arrival = Number(body.arrival_pct_delta ?? 0);
    const exportDelta = Number(body.export_demand_pct_delta ?? 0);

    const baseFc = await getLatestForecast(env, marketId);
    const scenarios = buildScenarios(baseFc.horizons, rainfall, arrival, exportDelta);
    return jsonResponse({
      target_market: marketId,
      current_price: baseFc.current_price,
      assumptions: {
        rainfall_pct_delta: rainfall,
        arrival_pct_delta: arrival,
        export_demand_pct_delta: exportDelta,
      },
      scenarios,
    });
  }

  // Models & training
  if (path === "/api/models/leaderboard" && method === "GET") {
    const res = await env.DB.prepare(
      `SELECT model_id, algorithm, version, trained_at, training_duration_seconds,
              status, validation_metrics_json, artifact_path
       FROM model_registry ORDER BY trained_at DESC`
    ).all<{
      model_id: string;
      algorithm: string;
      version: string;
      trained_at: string;
      training_duration_seconds: number;
      status: string;
      validation_metrics_json: string;
      artifact_path: string;
    }>();

    return jsonResponse(
      res.results.map((r) => ({
        model_id: r.model_id,
        algorithm: r.algorithm,
        version: r.version,
        trained_at: r.trained_at,
        training_duration_seconds: round(Number(r.training_duration_seconds ?? 0), 1),
        status: r.status,
        validation_metrics: parseJsonSafe<Record<string, unknown>>(r.validation_metrics_json, {}),
        artifact_path: r.artifact_path,
      }))
    );
  }

  if (path === "/api/models/promote" && method === "POST") {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const modelId = String(body.model_id ?? "");
    const found = await env.DB.prepare(
      `SELECT model_id, algorithm FROM model_registry WHERE model_id = ?`
    ).bind(modelId).first<{ model_id: string; algorithm: string }>();
    if (!found) return jsonResponse({ detail: `Model ${modelId} not found` }, 404);

    await env.DB.batch([
      env.DB.prepare(`UPDATE model_registry SET status = 'VALIDATED' WHERE algorithm = ? AND status = 'ACTIVE'`).bind(found.algorithm),
      env.DB.prepare(`UPDATE model_registry SET status = 'ACTIVE', promoted_at = ? WHERE model_id = ?`).bind(new Date().toISOString(), modelId),
    ]);
    return jsonResponse({ status: "SUCCESS", promoted_model_id: modelId, algorithm: found.algorithm });
  }

  if (path === "/api/training/start" && method === "POST") {
    return jsonResponse(
      {
        status: "UNAVAILABLE_ON_EDGE",
        detail:
          "Full ML retraining (LightGBM, CatBoost, SARIMAX, PyTorch) runs locally via Python. Daily mandi prices and weather sync automatically on Cloudflare.",
      },
      501
    );
  }

  // Backtesting
  if (path === "/api/backtests/latest" && method === "GET") {
    const run = await env.DB.prepare(
      `SELECT run_id, model_id, start_origin, end_origin, overall_mae, overall_rmse,
              overall_mape, directional_accuracy, coverage_80pct, metrics_by_horizon_json, metrics_by_season_json
       FROM backtest_runs ORDER BY executed_at DESC LIMIT 1`
    ).first<{
      run_id: string;
      model_id: string;
      start_origin: string;
      end_origin: string;
      overall_mae: number;
      overall_rmse: number;
      overall_mape: number;
      directional_accuracy: number;
      coverage_80pct: number;
      metrics_by_horizon_json: string;
      metrics_by_season_json: string;
    }>();

    if (!run) {
      return jsonResponse({
        run_id: "NONE",
        overall_mae: 0,
        overall_rmse: 0,
        overall_mape: 0,
        directional_accuracy: 0,
        coverage_80pct: 0,
        metrics_by_horizon: {},
        metrics_by_season: {},
        predictions_sample: [],
      });
    }

    const preds = await env.DB.prepare(
      `SELECT forecast_origin, horizon_days, target_date, actual_price, predicted_price, p10, p90, residual
       FROM backtest_predictions WHERE run_id = ?
       ORDER BY forecast_origin ASC, horizon_days ASC LIMIT 300`
    ).bind(run.run_id).all<{
      forecast_origin: string;
      horizon_days: number;
      target_date: string;
      actual_price: number;
      predicted_price: number;
      p10: number;
      p90: number;
      residual: number;
    }>();

    return jsonResponse({
      run_id: run.run_id,
      model_id: run.model_id,
      start_origin: run.start_origin,
      end_origin: run.end_origin,
      overall_mae: round(Number(run.overall_mae), 2),
      overall_rmse: round(Number(run.overall_rmse), 2),
      overall_mape: round(Number(run.overall_mape), 2),
      directional_accuracy: round(Number(run.directional_accuracy), 2),
      coverage_80pct: round(Number(run.coverage_80pct), 2),
      metrics_by_horizon: parseJsonSafe<Record<string, unknown>>(run.metrics_by_horizon_json, {}),
      metrics_by_season: parseJsonSafe<Record<string, unknown>>(run.metrics_by_season_json, {}),
      predictions_sample: preds.results.map((p) => {
        const absErr = Math.abs(Number(p.residual));
        const pctErr = Number(p.actual_price) > 0 ? (absErr / Number(p.actual_price)) * 100 : 0;
        return { ...p, absolute_error: absErr, percentage_error: pctErr };
      }),
    });
  }

  // Data explorer, quality, sources & sync
  if (path === "/api/data/datasets" && method === "GET") {
    const [p, f, w, e, c] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS cnt, MIN(trade_date) AS mn, MAX(trade_date) AS mx, COUNT(DISTINCT market_id) AS mk FROM mandi_prices`).first<{ cnt: number; mn: string; mx: string; mk: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS cnt, MIN(trade_date) AS mn, MAX(trade_date) AS mx, COUNT(DISTINCT contract_symbol) AS mk FROM futures_daily_prices`).first<{ cnt: number; mn: string; mx: string; mk: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS cnt, MIN(observation_date) AS mn, MAX(observation_date) AS mx, COUNT(DISTINCT region_id) AS mk FROM weather_daily`).first<{ cnt: number; mn: string; mx: string; mk: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS cnt, MIN(period_start) AS mn, MAX(period_end) AS mx FROM export_statistics`).first<{ cnt: number; mn: string; mx: string }>(),
      env.DB.prepare(`SELECT COUNT(*) AS cnt, MIN(crop_year) AS mn, MAX(crop_year) AS mx FROM crop_production`).first<{ cnt: number; mn: string; mx: string }>(),
    ]);

    return jsonResponse([
      { dataset_name: "mandi_prices", layer: "GOLD", category: "Spot Prices & Arrivals", row_count: p?.cnt ?? 0, earliest_date: p?.mn ?? "", latest_date: p?.mx ?? "", markets_count: p?.mk ?? 0, storage_format: "Cloudflare D1", source: "AGMARKNET / Data.gov.in" },
      { dataset_name: "futures_daily_prices", layer: "GOLD", category: "NCDEX Futures Bhavcopy", row_count: f?.cnt ?? 0, earliest_date: f?.mn ?? "", latest_date: f?.mx ?? "", markets_count: f?.mk ?? 0, storage_format: "Cloudflare D1", source: "NCDEX" },
      { dataset_name: "weather_daily", layer: "GOLD", category: "Agroclimatology & Reanalysis", row_count: w?.cnt ?? 0, earliest_date: w?.mn ?? "", latest_date: w?.mx ?? "", markets_count: w?.mk ?? 0, storage_format: "Cloudflare D1", source: "NASA POWER & Open-Meteo" },
      { dataset_name: "export_statistics", layer: "SILVER", category: "Spices Board Trade Data", row_count: e?.cnt ?? 0, earliest_date: e?.mn ?? "", latest_date: e?.mx ?? "", markets_count: 1, storage_format: "Cloudflare D1", source: "Spices Board India" },
      { dataset_name: "crop_production", layer: "SILVER", category: "Acreage, Yield & Production", row_count: c?.cnt ?? 0, earliest_date: c?.mn ?? "", latest_date: c?.mx ?? "", markets_count: 2, storage_format: "Cloudflare D1", source: "DES Agri APY" },
    ]);
  }

  if (path === "/api/data/records" && method === "GET") {
    const requested = url.searchParams.get("dataset_name") ?? "mandi_prices";
    const table = ALLOWED_TABLES.has(requested) ? requested : "mandi_prices";
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") ?? 50) || 50));
    const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
    const search = (url.searchParams.get("search") ?? "").trim();

    const colsInfo = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const columns = colsInfo.results.map((c) => c.name);
    const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).first<{ cnt: number }>();

    let sql = `SELECT * FROM ${table}`;
    const binds: (string | number)[] = [];
    if (search && columns.length > 0) {
      sql += " WHERE " + columns.map((c) => `CAST("${c}" AS TEXT) LIKE ?`).join(" OR ");
      for (let i = 0; i < columns.length; i++) binds.push(`%${search}%`);
    }

    if (columns.includes("trade_date")) sql += " ORDER BY trade_date DESC";
    else if (columns.includes("observation_date")) sql += " ORDER BY observation_date DESC";
    else if (columns.includes("trained_at")) sql += " ORDER BY trained_at DESC";

    sql += " LIMIT ? OFFSET ?";
    binds.push(limit, offset);

    const rows = await env.DB.prepare(sql).bind(...binds).all();
    return jsonResponse({
      dataset_name: table,
      total_rows: totalRow?.cnt ?? 0,
      limit,
      offset,
      columns,
      rows: rows.results,
    });
  }

  if (path === "/api/data/quality" && method === "GET") {
    const [invalidP, boundErrs, missingFut, dups] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS c FROM mandi_prices WHERE modal_price <= 0 OR min_price <= 0`).first<{ c: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c FROM mandi_prices WHERE modal_price < min_price OR modal_price > max_price`).first<{ c: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c FROM futures_daily_prices WHERE settlement_price IS NULL OR settlement_price <= 0`).first<{ c: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c FROM (SELECT market_id, trade_date, COUNT(*) AS n FROM mandi_prices GROUP BY market_id, trade_date HAVING n > 1)`).first<{ c: number }>(),
    ]);

    const checks = [
      { name: "Zero/Negative Price Check", status: (invalidP?.c ?? 0) === 0 ? "PASSED" : "FAILED", flagged_count: invalidP?.c ?? 0, severity: "CRITICAL" },
      { name: "Modal Price Range Check (Min <= Modal <= Max)", status: (boundErrs?.c ?? 0) === 0 ? "PASSED" : "WARNING", flagged_count: boundErrs?.c ?? 0, severity: "HIGH" },
      { name: "Market Duplicate Records Check", status: (dups?.c ?? 0) === 0 ? "PASSED" : "FAILED", flagged_count: dups?.c ?? 0, severity: "CRITICAL" },
      { name: "Futures Settlement Price Integrity", status: (missingFut?.c ?? 0) === 0 ? "PASSED" : "WARNING", flagged_count: missingFut?.c ?? 0, severity: "HIGH" },
    ];
    const allPassed = checks.filter((c) => c.severity === "CRITICAL").every((c) => c.status === "PASSED");
    return jsonResponse({
      overall_quality_status: allPassed ? "EXCELLENT" : "NEEDS_ATTENTION",
      timestamp: new Date().toISOString(),
      checks,
    });
  }

  if (path === "/api/data/sources" && method === "GET") {
    const [agm, dg, dgSync, ncdex, nasa, om, exp, crop] = await Promise.all([
      env.DB.prepare(`SELECT COUNT(*) AS c FROM mandi_prices WHERE source_name LIKE 'AGMARKNET%'`).first<{ c: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c, MIN(trade_date) AS mn, MAX(trade_date) AS mx FROM mandi_prices WHERE source_name = 'DATA_GOV_IN'`).first<{ c: number; mn: string | null; mx: string | null }>(),
      env.DB.prepare(`SELECT sync_completed_at, status FROM source_sync_history WHERE source_name = 'DATA_GOV_IN' ORDER BY sync_started_at DESC LIMIT 1`).first<{ sync_completed_at: string | null; status: string }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c FROM futures_daily_prices`).first<{ c: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c FROM weather_daily WHERE source_name = 'NASA_POWER'`).first<{ c: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c, MIN(observation_date) AS mn, MAX(observation_date) AS mx FROM weather_daily WHERE source_name = 'OPEN_METEO'`).first<{ c: number; mn: string | null; mx: string | null }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c FROM export_statistics`).first<{ c: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS c FROM crop_production`).first<{ c: number }>(),
    ]);

    const hasKey = Boolean(readSecretKey(env));
    const dgCount = dg?.c ?? 0;
    const dgLast = dgSync?.sync_completed_at ? dgSync.sync_completed_at.slice(0, 16).replace("T", " ") : hasKey ? "Not synced yet" : "Waiting for secret";
    const dgStatus = hasKey && dgCount > 0 ? "Connected" : hasKey ? "Key configured" : "API key needed";

    return jsonResponse([
      { id: "agmarknet", name: "AGMARKNET", category: "Spot Mandi Prices & Arrivals", website: "https://agmarknet.gov.in", status: (agm?.c ?? 0) > 0 ? "Connected" : "Configured", historical_period: "2020 to 2026", records_count: agm?.c ?? 0, freshness: "Historical baseline", last_sync: "Seeded", notes: "Primary benchmark data for Unjha and regional mandis." },
      { id: "ncdex", name: "NCDEX", category: "Exchange Futures & Bhavcopy", website: "https://www.ncdex.com", status: (ncdex?.c ?? 0) > 0 ? "Connected" : "Configured", historical_period: "2020 to 2026", records_count: ncdex?.c ?? 0, freshness: "Daily Bhavcopy", last_sync: "Seeded", notes: "Jeera futures settlements, volume, and open interest." },
      { id: "nasa_power", name: "NASA POWER", category: "Agroclimatology Meteorology", website: "https://power.larc.nasa.gov", status: (nasa?.c ?? 0) > 0 ? "Connected" : "Configured", historical_period: "2021 to 2024", records_count: nasa?.c ?? 0, freshness: "Official NASA Point API", last_sync: "Seeded", notes: "Daily temperatures, rainfall, and solar radiation for Gujarat & Rajasthan." },
      { id: "open_meteo", name: "Open-Meteo", category: "Reanalysis & Weather Forecasts", website: "https://open-meteo.com", status: (om?.c ?? 0) > 0 ? "Connected" : "Configured", historical_period: om?.mn && om?.mx ? `${om.mn} to ${om.mx}` : "2021 to present", records_count: om?.c ?? 0, freshness: "Daily auto-sync", last_sync: om?.mx ?? "Active", notes: "High-resolution regional weather archive (free, no API key)." },
      { id: "spices_board", name: "Spices Board India", category: "Trade & Export Statistics", website: "https://www.indianspices.com", status: (exp?.c ?? 0) > 0 ? "Connected" : "Manual Import", historical_period: "FY20-21 to FY24-25", records_count: exp?.c ?? 0, freshness: "Annual & Quarterly Releases", last_sync: "Seeded", notes: "Official export volumes and export value realizations." },
      { id: "crop_statistics", name: "DES Agri Crop APY", category: "Area, Production & Yield", website: "https://data.desagri.gov.in", status: (crop?.c ?? 0) > 0 ? "Connected" : "Configured", historical_period: "2020-21 to 2023-24", records_count: crop?.c ?? 0, freshness: "Annual Survey Releases", last_sync: "Seeded", notes: "State & district cumin sowing area and production estimates." },
      { id: "datagov", name: "Data.gov.in (OGD)", category: "Automated Mandi Price Feed", website: "https://www.data.gov.in", status: dgStatus, historical_period: dgCount > 0 && dg?.mn && dg?.mx ? `${dg.mn} to ${dg.mx}` : "Live daily forward feed", records_count: dgCount, freshness: `Last sync: ${dgLast}`, last_sync: dgLast, notes: "Official daily Agmarknet prices via OGD API. Runs automatically every day at 18:30 IST via Cloudflare Cron Trigger." },
    ]);
  }

  if (path === "/api/data/sources/datagov/test" && method === "GET") {
    const apiKey = readSecretKey(env);
    if (!apiKey) {
      return jsonResponse({ status: "AUTH_REQUIRED", provider: "DATA_GOV_IN", message: "Set DATAGOV_API_KEY Worker secret." });
    }
    try {
      const u = new URL(DATAGOV_API_URL);
      u.searchParams.set("api-key", apiKey);
      u.searchParams.set("format", "json");
      u.searchParams.set("limit", "1");
      const data = await fetchJsonWithTimeout(u.toString(), 10000);
      if (Array.isArray(data.records)) {
        return jsonResponse({ status: "CONNECTED", provider: "DATA_GOV_IN", http_code: 200, total_available: data.total });
      }
      return jsonResponse({ status: "AUTH_FAILED", provider: "DATA_GOV_IN", message: String(data.message ?? "Invalid response") });
    } catch (err) {
      return jsonResponse({ status: "ERROR", provider: "DATA_GOV_IN", error: err instanceof Error ? err.message : String(err) }, 502);
    }
  }

  if (path === "/api/data/sync" && method === "POST") {
    const result = await runDailySync(env);
    return jsonResponse(result);
  }

  return jsonResponse({ detail: "Not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        logEvent("error", "api request failed", {
          method: request.method,
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err),
        });
        return jsonResponse({ detail: "Internal server error" }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    logEvent("info", "scheduled daily sync started", { cron: controller.cron });
    ctx.waitUntil(
      runDailySync(env).then((res) => {
        logEvent("info", "scheduled daily sync finished", res);
      })
    );
  },
} satisfies ExportedHandler<Env>;
