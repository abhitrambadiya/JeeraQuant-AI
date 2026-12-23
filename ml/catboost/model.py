"""
CatBoost Forecasting Engine for JeeraQuant AI.
Specialized in handling nonlinear interactions, cyclical seasonal features, and quantile calibration.
"""

import os
import joblib
import logging
from typing import Dict, Any, List, Tuple, Optional
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

logger = logging.getLogger("jeeraquant.catboost")


class CatBoostForecaster:
    HORIZONS = [1, 7, 15, 30, 60, 90]

    def __init__(self, target_market: str = "unjha", model_dir: str = "models/checkpoints/catboost"):
        self.target_market = target_market
        self.model_dir = model_dir
        os.makedirs(model_dir, exist_ok=True)
        self.models: Dict[int, CatBoostRegressor] = {}
        self.feature_names: List[str] = []
        self.residual_quantiles: Dict[int, Tuple[float, float]] = {}
        self.feature_importances_: Dict[str, float] = {}

    def get_feature_cols(self, df: pd.DataFrame) -> List[str]:
        target_cols = [c for c in df.columns if c.startswith("target_")]
        exclude = ["trade_date", "modal_price", "min_price", "max_price"] + target_cols
        return [c for c in df.columns if c not in exclude and np.issubdtype(df[c].dtype, np.number)]

    def fit_all_horizons(
        self,
        df_train: pd.DataFrame,
        df_val: Optional[pd.DataFrame] = None
    ) -> Dict[str, Any]:
        self.feature_names = self.get_feature_cols(df_train)
        results = {}
        imp_accum = {f: 0.0 for f in self.feature_names}

        for h in self.HORIZONS:
            target_col = f"target_log_return_{h}"
            train_mask = df_train[target_col].notna()
            X_tr = df_train.loc[train_mask, self.feature_names]
            y_tr = df_train.loc[train_mask, target_col]

            eval_set = None
            if df_val is not None:
                val_mask = df_val[target_col].notna()
                if val_mask.sum() > 0:
                    eval_set = (df_val.loc[val_mask, self.feature_names], df_val.loc[val_mask, target_col])

            model = CatBoostRegressor(
                iterations=250,
                learning_rate=0.04,
                depth=5,
                l2_leaf_reg=3.0,
                random_seed=42,
                verbose=0
            )
            model.fit(X_tr, y_tr, eval_set=eval_set, early_stopping_rounds=25 if eval_set else None, verbose=False)
            self.models[h] = model

            # Accumulate feature importances
            for f, imp in zip(self.feature_names, model.get_feature_importance()):
                imp_accum[f] += float(imp)

            # Residuals calibration
            preds = model.predict(X_tr)
            res = y_tr.values - preds
            p10 = float(np.percentile(res, 10))
            p90 = float(np.percentile(res, 90))
            self.residual_quantiles[h] = (p10, p90)

            results[f"horizon_{h}"] = {"p10_res": p10, "p90_res": p90}

        total_imp = sum(imp_accum.values()) + 1e-8
        self.feature_importances_ = {k: round(v / total_imp, 4) for k, v in sorted(imp_accum.items(), key=lambda x: x[1], reverse=True)}

        self.save_artifacts()
        return results

    def predict(self, current_row: pd.Series, current_price: float) -> Dict[int, Dict[str, float]]:
        X = pd.DataFrame([current_row[self.feature_names].values], columns=self.feature_names)
        predictions = {}

        for h, model in self.models.items():
            pred_log_ret = float(model.predict(X)[0])
            pred_price = current_price * np.exp(pred_log_ret)

            p10_res, p90_res = self.residual_quantiles.get(h, (-0.05, 0.05))
            p10_price = current_price * np.exp(pred_log_ret + p10_res)
            p90_price = current_price * np.exp(pred_log_ret + p90_res)

            pct_change = ((pred_price - current_price) / current_price) * 100.0
            direction = "INCREASE" if pct_change > 1.0 else ("DECREASE" if pct_change < -1.0 else "STABLE")

            predictions[h] = {
                "predicted_price": round(pred_price, 2),
                "p10": round(p10_price, 2),
                "p50": round(pred_price, 2),
                "p90": round(p90_price, 2),
                "pct_change": round(pct_change, 2),
                "direction": direction
            }
        return predictions

    def save_artifacts(self):
        filepath = os.path.join(self.model_dir, f"catboost_{self.target_market}.joblib")
        joblib.dump({
            "models": self.models,
            "feature_names": self.feature_names,
            "residual_quantiles": self.residual_quantiles,
            "feature_importances_": self.feature_importances_,
            "target_market": self.target_market
        }, filepath)
        logger.info(f"Saved CatBoost models to {filepath}")

    def load_artifacts(self) -> bool:
        filepath = os.path.join(self.model_dir, f"catboost_{self.target_market}.joblib")
        if os.path.exists(filepath):
            data = joblib.load(filepath)
            self.models = data["models"]
            self.feature_names = data["feature_names"]
            self.residual_quantiles = data["residual_quantiles"]
            self.feature_importances_ = data.get("feature_importances_", {})
            return True
        return False
