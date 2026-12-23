/**
 * Formatting and plain-language helpers for JeeraQuant UI.
 */

export function formatINR(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return `₹${Number(value).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatSignedINR(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  const abs = Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (n > 0) return `+₹${abs}`;
  if (n < 0) return `-₹${abs}`;
  return `₹${abs}`;
}

export function formatSignedPct(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  const n = Number(value);
  const formatted = Math.abs(n).toFixed(decimals);
  if (n > 0) return `+${formatted}%`;
  if (n < 0) return `-${formatted}%`;
  return `${formatted}%`;
}

export function formatDate(raw: string | null | undefined, style: "short" | "medium" | "axis" = "medium"): string {
  if (!raw) return "—";
  const datePart = String(raw).slice(0, 10);
  const [y, m, d] = datePart.split("-").map(Number);
  if (!y || !m || !d) return datePart;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (style === "axis") {
    return dt.toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });
  }
  if (style === "short") {
    return dt.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  }
  return dt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatAxisRupee(value: number): string {
  if (value >= 1000) {
    const k = value / 1000;
    return `₹${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `₹${value}`;
}

export function formatDirectionLabel(dir: string | undefined): string {
  switch ((dir || "").toUpperCase()) {
    case "INCREASE":
      return "Likely up";
    case "DECREASE":
      return "Likely down";
    default:
      return "Steady";
  }
}

export function getSeasonalPhase(dateStr: string | null | undefined): {
  stage: string;
  note: string;
} {
  if (!dateStr) {
    return {
      stage: "—",
      note: "Seasonal crop phase updates once the latest mandi date loads.",
    };
  }
  const month = Number(String(dateStr).slice(5, 7));
  if (!(month >= 1 && month <= 12)) {
    return {
      stage: "—",
      note: "Seasonal crop phase updates once the latest mandi date loads.",
    };
  }
  if (month === 10 || month === 11) {
    return { stage: "Sowing window", note: "Farmers plant the winter cumin crop across Gujarat and Rajasthan." };
  }
  if (month === 12 || month === 1) {
    return { stage: "Winter growth", note: "Cool, dry nights support healthy plants before flowering." };
  }
  if (month === 2) {
    return { stage: "Flowering & early harvest", note: "Weather sensitivity is highest; early lots begin entering mandis." };
  }
  if (month >= 3 && month <= 5) {
    return { stage: "Peak mandi arrivals", note: "New harvest volume peaks and typically weighs on spot prices." };
  }
  return { stage: "Off-season trading", note: "Prices rely on stored stocks, domestic demand, and exports." };
}

export function getCropStageIndex(dateStr?: string | null): number {
  if (!dateStr) return -1;
  const month = Number(String(dateStr).slice(5, 7));
  if (!(month >= 1 && month <= 12)) return -1;
  if (month === 10 || month === 11) return 0; // Sowing
  if (month === 12) return 1; // Vegetative
  if (month === 1) return 2; // Flowering
  if (month === 2) return 3; // Harvest
  if (month >= 3 && month <= 5) return 4; // Peak arrivals
  return -1; // Off-season
}

const FEATURE_LABELS: Record<string, { label: string; detail: string }> = {
  price_lag_1: {
    label: "Yesterday's mandi price",
    detail: "Most recent closing modal price acts as the baseline anchor.",
  },
  price_rolling_mean_7: {
    label: "7-day average price",
    detail: "Short-term momentum from the past week of auctions.",
  },
  arrivals_rolling_mean_30: {
    label: "30-day mandi arrivals",
    detail: "Recent physical cumin supply entering the market yard.",
  },
  futures_spot_basis: {
    label: "Futures vs spot gap",
    detail: "Difference between NCDEX front-month futures and cash spot.",
  },
  sin_day_of_year: {
    label: "Time of year (seasonality)",
    detail: "Recurring annual harvest and demand cycle.",
  },
  rainfall_cumulative_90: {
    label: "90-day Gujarat rainfall",
    detail: "Cumulative rain across North Gujarat growing districts.",
  },
  is_peak_arrivals: {
    label: "Peak arrival season",
    detail: "Whether the market is in the March–May post-harvest period.",
  },
  heat_stress_count_30: {
    label: "Hot days (>36°C, last 30d)",
    detail: "Heat stress that can affect crop yield during seed filling.",
  },
  export_quantity_tonnes: {
    label: "Monthly cumin exports",
    detail: "Export shipments reported by the Spices Board of India.",
  },
  open_interest_diff_7: {
    label: "7-day futures interest shift",
    detail: "Weekly change in open NCDEX contracts.",
  },
};

export function humanizeFeature(name: string, fallbackDesc?: string): {
  label: string;
  detail: string;
} {
  if (FEATURE_LABELS[name]) return FEATURE_LABELS[name];
  const label = name
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  return { label, detail: fallbackDesc || "" };
}

export function formatModelName(key: string): string {
  const map: Record<string, string> = {
    ensemble: "Combined forecast",
    lightgbm: "LightGBM",
    catboost: "CatBoost",
    sarimax: "SARIMAX",
    tft: "Temporal Transformer",
  };
  return map[key.toLowerCase()] || key;
}

export function formatDatasetLabel(name: string): string {
  const map: Record<string, string> = {
    mandi_prices: "Mandi prices",
    mandi_arrivals: "Daily arrivals",
    futures_daily_prices: "NCDEX futures",
    weather_daily: "Regional weather",
    export_statistics: "Export stats",
    crop_production: "Crop production",
  };
  return map[name] || name.replace(/_/g, " ");
}
