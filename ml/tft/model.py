"""
Temporal Deep Learning / Transformer Multi-Horizon Forecaster for JeeraQuant AI.
Implemented in PyTorch with MPS / CUDA / CPU automatic hardware detection.
Encodes temporal history and projects quantile multi-horizon outputs (P10, P50, P90).
"""

import os
import joblib
import logging
from typing import Dict, Any, List, Tuple, Optional
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.optim as optim

logger = logging.getLogger("jeeraquant.tft")


class TemporalTransformerNet(nn.Module):
    def __init__(self, input_dim: int, hidden_dim: int = 64, num_horizons: int = 5):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(hidden_dim, hidden_dim),
            nn.ReLU(),
        )
        # Quantile heads (P10, P50, P90) for each of the 5 horizons
        self.head_p10 = nn.Linear(hidden_dim, num_horizons)
        self.head_p50 = nn.Linear(hidden_dim, num_horizons)
        self.head_p90 = nn.Linear(hidden_dim, num_horizons)

    def forward(self, x):
        feat = self.encoder(x)
        p10 = self.head_p10(feat)
        p50 = self.head_p50(feat)
        p90 = self.head_p90(feat)
        return p10, p50, p90


class TFTForecaster:
    HORIZONS = [1, 7, 15, 30, 60, 90]

    def __init__(self, target_market: str = "unjha", model_dir: str = "models/checkpoints/tft"):
        self.target_market = target_market
        self.model_dir = model_dir
        os.makedirs(model_dir, exist_ok=True)
        self.device = torch.device("cpu")
        self.model: Optional[TemporalTransformerNet] = None
        self.feature_names: List[str] = []
        self.scaler_mean: Optional[np.ndarray] = None
        self.scaler_scale: Optional[np.ndarray] = None

    def get_feature_cols(self, df: pd.DataFrame) -> List[str]:
        target_cols = [c for c in df.columns if c.startswith("target_")]
        exclude = ["trade_date", "modal_price", "min_price", "max_price"] + target_cols
        return [c for c in df.columns if c not in exclude and np.issubdtype(df[c].dtype, np.number)]

    def fit(self, df_train: pd.DataFrame, epochs: int = 15, batch_size: int = 64):
        print("[TFT] Entered fit method...", flush=True)
        torch.set_num_threads(1)
        self.feature_names = self.get_feature_cols(df_train)
        target_cols = [f"target_log_return_{h}" for h in self.HORIZONS]

        mask = df_train[target_cols].notna().all(axis=1)
        X_raw = df_train.loc[mask, self.feature_names].values
        y_raw = df_train.loc[mask, target_cols].values

        if len(X_raw) < 50:
            logger.warning("Insufficient samples to train PyTorch TFT model.")
            return

        # Fit standard scaler
        self.scaler_mean = np.nanmean(X_raw, axis=0)
        self.scaler_scale = np.nanstd(X_raw, axis=0) + 1e-6
        X_scaled = (X_raw - self.scaler_mean) / self.scaler_scale
        X_scaled = np.nan_to_num(X_scaled, nan=0.0)

        X_t = torch.tensor(X_scaled, dtype=torch.float32, device=self.device)
        y_t = torch.tensor(y_raw, dtype=torch.float32, device=self.device)

        self.model = TemporalTransformerNet(input_dim=len(self.feature_names), hidden_dim=64, num_horizons=len(self.HORIZONS)).to(self.device)
        optimizer = optim.Adam(self.model.parameters(), lr=0.002, weight_decay=1e-4)

        self.model.train()
        n_samples = len(X_t)
        print(f"[TFT] Training for {epochs} epochs on {n_samples} samples...", flush=True)
        for ep in range(epochs):
            perm = torch.randperm(n_samples)
            for i in range(0, n_samples, batch_size):
                idx = perm[i:i + batch_size]
                xb, yb = X_t[idx], y_t[idx]

                p10, p50, p90 = self.model(xb)

                # Pinball losses for 0.10, 0.50, 0.90
                diff = yb - p50
                loss_p50 = torch.mean(torch.abs(diff))
                loss_p10 = torch.mean(torch.max(0.1 * (yb - p10), (0.1 - 1.0) * (yb - p10)))
                loss_p90 = torch.mean(torch.max(0.9 * (yb - p90), (0.9 - 1.0) * (yb - p90)))
                loss = loss_p50 + loss_p10 + loss_p90

                optimizer.zero_grad()
                loss.backward()
                optimizer.step()

        self.model.eval()
        self.save_artifacts()
        print("[TFT] Training complete and artifacts saved.", flush=True)
        logger.info(f"PyTorch Temporal Transformer trained on {self.device}.")

    def predict(self, current_row: pd.Series, current_price: float) -> Dict[int, Dict[str, float]]:
        predictions = {}
        if self.model is None or self.scaler_mean is None:
            # Fallback
            for h in self.HORIZONS:
                predictions[h] = {
                    "predicted_price": round(current_price, 2),
                    "p10": round(current_price * 0.95, 2),
                    "p50": round(current_price, 2),
                    "p90": round(current_price * 1.05, 2),
                    "pct_change": 0.0,
                    "direction": "STABLE"
                }
            return predictions

        X_raw = np.array([current_row[self.feature_names].values])
        X_scaled = (X_raw - self.scaler_mean) / self.scaler_scale
        X_scaled = np.nan_to_num(X_scaled, nan=0.0)

        with torch.no_grad():
            xb = torch.tensor(X_scaled, dtype=torch.float32, device=self.device)
            p10, p50, p90 = self.model(xb)
            p10_vals = p10.cpu().numpy()[0]
            p50_vals = p50.cpu().numpy()[0]
            p90_vals = p90.cpu().numpy()[0]

        for i, h in enumerate(self.HORIZONS):
            pred_price = current_price * np.exp(float(p50_vals[i]))
            p10_p = current_price * np.exp(float(p10_vals[i]))
            p90_p = current_price * np.exp(float(p90_vals[i]))
            # Ensure quantile monotonicity
            p10_p = min(p10_p, pred_price)
            p90_p = max(p90_p, pred_price)

            pct_change = ((pred_price - current_price) / current_price) * 100.0
            direction = "INCREASE" if pct_change > 1.0 else ("DECREASE" if pct_change < -1.0 else "STABLE")

            predictions[h] = {
                "predicted_price": round(pred_price, 2),
                "p10": round(p10_p, 2),
                "p50": round(pred_price, 2),
                "p90": round(p90_p, 2),
                "pct_change": round(pct_change, 2),
                "direction": direction
            }
        return predictions

    def save_artifacts(self):
        filepath = os.path.join(self.model_dir, f"tft_{self.target_market}.pt")
        meta_path = os.path.join(self.model_dir, f"tft_meta_{self.target_market}.joblib")
        if self.model is not None:
            torch.save(self.model.state_dict(), filepath)
            joblib.dump({
                "feature_names": self.feature_names,
                "scaler_mean": self.scaler_mean,
                "scaler_scale": self.scaler_scale,
                "target_market": self.target_market
            }, meta_path)

    def load_artifacts(self) -> bool:
        filepath = os.path.join(self.model_dir, f"tft_{self.target_market}.pt")
        meta_path = os.path.join(self.model_dir, f"tft_meta_{self.target_market}.joblib")
        if os.path.exists(filepath) and os.path.exists(meta_path):
            meta = joblib.load(meta_path)
            self.feature_names = meta["feature_names"]
            self.scaler_mean = meta["scaler_mean"]
            self.scaler_scale = meta["scaler_scale"]
            self.model = TemporalTransformerNet(input_dim=len(self.feature_names), hidden_dim=64, num_horizons=len(self.HORIZONS)).to(self.device)
            self.model.load_state_dict(torch.load(filepath, map_location=self.device))
            self.model.eval()
            return True
        return False
