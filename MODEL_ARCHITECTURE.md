# MODEL_ARCHITECTURE.md — Forecasting Methodology & Mathematics

This document details the quantitative time-series forecasting methodology, loss functions, estimator configurations, and uncertainty calibration frameworks deployed within **JeeraQuant AI**.

---

## 1. Problem Formulation: Multi-Horizon Direct Forecasting

Let $P_t$ represent the observed modal spot price (in ₹/quintal) of Indian cumin at benchmark Unjha Mandi on calendar trading day $t$.

The principal forecasting objective is to estimate the future price $P_{t+h}$ for multiple forward horizons:
$$h \in \{7, 15, 30, 60, 90\} \text{ calendar days}$$
with primary emphasis on the **90-day horizon ($h=90$)**.

### Direct Horizon Formulation vs Recursive Autoregression
Rather than using recursive one-step-ahead forecasting (which compounds error over 90 days and suffers from error accumulation), JeeraQuant AI employs a **Direct Multi-Horizon Forecasting Architecture**. For each target horizon $h$, a dedicated estimator $f_h(\mathbf{x}_t)$ is fitted:
$$\hat{y}_{t, h} = f_h(\mathbf{x}_t)$$
where $\mathbf{x}_t \in \mathbb{R}^D$ is the information vector strictly available on or before day $t$.

### Target Transformation
To stabilize variance across agricultural cycles and structural rallies (e.g., the 2023 price surge from ₹30,000 to ₹62,000/qtl), the estimators predict the forward log-return:
$$y_{t, h} = \ln\left(\frac{P_{t+h}}{P_t}\right)$$
The projected nominal spot price is subsequently recovered as:
$$\hat{P}_{t+h} = P_t \cdot \exp\left(\hat{y}_{t, h}\right)$$

---

## 2. Model Zoo Specifications

### Model 0 — Statistical Baselines
Baselines establish the non-negotiable performance floor that advanced ML models must convincingly beat:
1. **Random Walk (Last Observed Price):**
   $$\hat{P}_{t+h}^{\text{RW}} = P_t$$
2. **Seasonal Naïve (Annual Lag):**
   $$\hat{P}_{t+h}^{\text{SN}} = P_{t+h-365.25}$$
3. **Rolling Simple Moving Average (30-day):**
   $$\hat{P}_{t+h}^{\text{SMA}} = \frac{1}{30} \sum_{i=0}^{29} P_{t-i}$$
4. **Autoregressive Benchmark AR(1):**
   $$\hat{P}_{t+h}^{\text{AR}} = \mu + \phi^h (P_t - \mu)$$
   where $\phi \approx 0.98$ is the OLS-calibrated persistence coefficient.

### Model 1 — LightGBM Multi-Horizon Gradient Boosters
- **Objective:** Strong non-linear tabular forecasting with L1/L2 leaf regularization.
- **Loss Function:** Huber Loss with $\delta = 1.35$ (robust to legitimate market supply shock spikes):
  $$L_\delta(y, \hat{y}) = \begin{cases} \frac{1}{2}(y - \hat{y})^2 & \text{for } |y - \hat{y}| \le \delta \\ \delta |y - \hat{y}| - \frac{1}{2}\delta^2 & \text{otherwise} \end{cases}$$
- **Hyperparameter Space (Tuned via Optuna):**
  - `num_leaves`: 15 to 63
  - `max_depth`: 4 to 8
  - `learning_rate`: 0.02 to 0.08
  - `n_estimators`: 200 to 500
  - `feature_fraction`: 0.70 to 0.90
  - `lambda_l1`, `lambda_l2`: 0.1 to 5.0

### Model 2 — CatBoost Regressor
- **Objective:** Symmetric tree architecture capturing complex interactions between calendar seasonality, agricultural stages, and weather anomalies.
- **Loss:** RMSE with ordered boosting to suppress target leakage in gradient calculations.
- **Tuning:** `depth`: 5 to 7, `l2_leaf_reg`: 3 to 10, `learning_rate`: 0.03.

### Model 3 — SARIMAX Econometric Benchmark
- **Specification:** State-space $(p, d, q) \times (P, D, Q)_s$ model fitted on resampled weekly series:
  $$\Phi_P(B^s)\phi_p(B)(1-B)^d(1-B^s)^D P_t = \Theta_Q(B^s)\theta_q(B)\epsilon_t + \mathbf{\beta}^\top \mathbf{Z}_t$$
- Exogenous regressors $\mathbf{Z}_t$ include cyclical sinusoidal terms and known holiday/season indicators. Future observed weather or prices are never passed as exogenous variables.

### Model 4 — PyTorch Temporal Fusion Transformer (TFT)
- **Architecture:** Multi-head temporal self-attention with Gated Residual Networks (GRNs) and Variable Selection Networks (VSNs).
- **Encoder Length:** 90 business days of historical observed context.
- **Decoder Length:** Multi-step forward horizon.
- **Quantile Loss Function:** Directly minimizes Quantile Pinball Loss for percentiles $\alpha \in \{0.10, 0.50, 0.90\}$:
  $$QL_\alpha(y, \hat{y}_\alpha) = \max\left(\alpha (y - \hat{y}_\alpha), (1-\alpha)(\hat{y}_\alpha - y)\right)$$
- **Hardware Acceleration:** Auto-selects Apple Silicon MPS (Metal Performance Shaders) or CUDA when available; gracefully falls back to CPU threading.

---

## 3. Horizon-Specific Inverse-Variance Weighted Ensemble

Let $e_{m, h}$ denote the historical walk-forward Mean Absolute Error of model $m \in \{1, \dots, M\}$ on horizon $h$.

The ensemble weight $w_{m, h}$ is assigned inversely proportional to squared validation error:
$$w_{m, h} = \frac{e_{m, h}^{-2}}{\sum_{k=1}^M e_{k, h}^{-2}}$$
Subject to:
$$w_{m, h} \ge 0 \quad \text{and} \quad \sum_{m=1}^M w_{m, h} = 1$$

The combined point forecast is given by:
$$\hat{P}_{t, h}^{\text{Ensemble}} = \sum_{m=1}^M w_{m, h} \cdot \hat{P}_{t, h}^{(m)}$$

If an individual standalone model outperforms the ensemble on a specific horizon, the superior standalone model dominates the horizon weight allocation.

---

## 4. Probabilistic Prediction Intervals & Calibration

For any forward horizon $h$, the prediction interval $[P10_{t+h}, P90_{t+h}]$ is constructed to provide an $80\%$ coverage probability:
$$P\left(P_{t+h} \in [P10_{t+h}, P90_{t+h}]\right) \approx 0.80$$

Empirical residual calibration calculates the historical error quantiles $\hat{q}_{0.10, h}$ and $\hat{q}_{0.90, h}$ across out-of-sample backtest residuals:
$$P10_{t+h} = \hat{P}_{t+h} \cdot \exp\left(\hat{q}_{0.10, h}\right)$$
$$P90_{t+h} = \hat{P}_{t+h} \cdot \exp\left(\hat{q}_{0.90, h}\right)$$

Monotonicity ($P10 \le P50 \le P90$) is mathematically guaranteed across all generated forecasts.

---

## 5. Economic Scenario Engine

The scenario simulation module applies structural macroeconomic and agroclimatic shocks to baseline forecasts:
$$\hat{P}_{t+h}^{\text{Scenario}} = \hat{P}_{t+h}^{\text{Base}} \cdot \left(1 + \beta_{\text{rain}} \cdot \Delta_{\text{rain}} + \beta_{\text{arr}} \cdot \Delta_{\text{arr}} + \beta_{\text{exp}} \cdot \Delta_{\text{exp}}\right)$$
Where the elasticity parameters are empirically estimated from historical regressions:
- $\beta_{\text{arr}} = -0.32$ (Arrival volume supply elasticity: higher arrivals compress spot price).
- $\beta_{\text{rain}} = +0.22$ (Adverse weather shock: rainfall deficit during vegetative phase tightens supply, lifting prices).
- $\beta_{\text{exp}} = +0.28$ (Export demand elasticity: international shipments strengthen domestic spot basis).
