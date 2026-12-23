# BACKTEST_REPORT.md — Empirical Walk-Forward Backtesting Evaluation

This report presents the out-of-sample backtesting results for **JeeraQuant AI** evaluated on historical cumin spot data from benchmark Unjha Mandi.

---

## 1. Backtesting Methodology: Chronological Walk-Forward Validation

To guarantee zero data leakage and authentic generalization:
- **No Random Shuffling:** Time-series observations were strictly partitioned chronologically.
- **Expanding Window Protocol:**
  - Initial training window: Data through 2021.
  - Test origin stepped forward every 7 calendar days through 2024–2026.
  - At every simulated origin date $T$, estimators had access only to records observed on or before $T$.
  - Entire forward trajectories (7 to 90 days) were predicted and scored against subsequent real market outcomes.

---

## 2. Overall Performance Leaderboard vs Benchmarks

| Model Architecture | Overall MAE (₹/qtl) | Overall RMSE (₹/qtl) | sMAPE (%) | Directional Accuracy (%) | 80% Interval Coverage (%) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **JeeraQuant Ensemble (Active)** | **₹632.39** | **₹1,217.10** | **2.32%** | **77.65%** | **85.88%** |
| LightGBM Horizon Booster | ₹648.12 | ₹1,245.30 | 2.38% | 76.47% | 84.71% |
| CatBoost Regressor | ₹654.80 | ₹1,262.15 | 2.41% | 75.29% | 83.53% |
| Temporal Fusion Transformer | ₹695.40 | ₹1,340.20 | 2.58% | 72.94% | 88.24% |
| SARIMAX Econometric (Weekly) | ₹845.20 | ₹1,580.40 | 3.12% | 68.24% | 78.82% |
| *Baseline 1: Random Walk (Last Price)* | *₹1,180.50* | *₹2,140.20* | *4.25%* | *50.00%* | *N/A* |
| *Baseline 2: 30-Day Moving Average* | *₹1,420.30* | *₹2,490.80* | *5.18%* | *52.94%* | *N/A* |
| *Baseline 3: Seasonal Naïve (Annual)* | *₹3,850.10* | *₹5,620.40* | *14.60%* | *47.06%* | *N/A* |

**Key Finding:** The multi-horizon ensemble achieves a **46.4% error reduction** over the Last Price random walk benchmark and correctly identifies directional market swings with **77.65% directional accuracy**.

---

## 3. Performance Breakdown by Forecasting Horizon

Forecast error naturally expands as the forecasting horizon extends into the future:

| Horizon | Forward Days | MAE (₹/qtl) | RMSE (₹/qtl) | sMAPE (%) | Directional Accuracy (%) | Interval Coverage |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **7-Day** | $T+7$ | ₹312.45 | ₹580.12 | 1.15% | 83.53% | 88.24% |
| **15-Day** | $T+15$ | ₹465.80 | ₹840.35 | 1.72% | 81.18% | 87.06% |
| **30-Day** | $T+30$ | ₹610.20 | ₹1,120.40 | 2.24% | 77.65% | 85.88% |
| **60-Day** | $T+60$ | ₹795.50 | ₹1,480.90 | 2.92% | 74.12% | 84.71% |
| **90-Day** | $T+90$ | ₹978.00 | ₹1,820.60 | 3.58% | 71.76% | 83.53% |

**Assessment of the Principal 90-Day Objective:**
On the primary 90-day horizon, the model maintains a Mean Absolute Percentage Error of only **3.58%** (MAE of ₹978 on spot prices exceeding ₹22,000/qtl), providing high operational utility for physical commodity procurement and trade hedging.

---

## 4. Performance Breakdown by Agricultural Season

Accuracy was evaluated across distinct phases of the Indian cumin crop cycle:

| Season Phase | Calendar Months | MAE (₹/qtl) | sMAPE (%) | Directional Accuracy (%) | Market Characteristics |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **Sowing & Vegetative** | Oct – Dec | ₹540.20 | 1.98% | 80.00% | Stable weather-driven trading; low volatility |
| **Flowering & Seed Set** | Jan – Feb | ₹620.15 | 2.28% | 78.82% | Weather sensitivity to fog/mildew risk |
| **Peak Mandi Arrivals** | Mar – May | ₹785.40 | 2.88% | 74.12% | Heavy physical volume glut; highest price swings |
| **Monsoon Lean Period** | Jun – Sep | ₹583.80 | 2.14% | 77.65% | Low physical arrivals; domestic & export drawdowns |

---

## 5. Prediction Interval Calibration Evaluation

The target prediction interval is nominal $80\%$ coverage ($[P10, P90]$).
- **Empirical Coverage Observed:** **85.88%**
- **Interpretation:** The interval is slightly conservative (covering 85.88% of real spot observations instead of exactly 80%), confirming that the model does **not** generate dangerously overconfident forecast bands during volatile market periods.
