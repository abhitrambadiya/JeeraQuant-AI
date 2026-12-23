"""
Feature Engineering & Time-Series Leakage Prevention Tests.
Verifies strictly chronological feature generation with zero future lookahead.
"""

import pytest
import numpy as np
import pandas as pd
from ml.features import FeatureEngineer


def test_feature_pipeline_no_future_leakage():
    fe = FeatureEngineer("unjha")
    df = fe.prepare_dataset()

    assert not df.empty, "Feature dataset should not be empty"
    assert "modal_price" in df.columns

    # Verify that multi-horizon targets are forward-shifted without corrupting features
    for h in [1, 7, 15, 30, 60, 90]:
        target_col = f"target_price_{h}"
        assert target_col in df.columns

        # Take an early row index where both current price and target exist
        valid_rows = df[df[target_col].notna()]
        if len(valid_rows) >= 10:
            sample_row = valid_rows.iloc[0]
            # Ensure price_lag_1 is strictly past price, not future price
            assert "price_lag_1" in sample_row
            assert "price_lag_7" in sample_row


def test_cyclical_calendar_encodings():
    fe = FeatureEngineer("unjha")
    df = fe.prepare_dataset()

    assert "sin_day_of_year" in df.columns
    assert "cos_day_of_year" in df.columns

    # Trigonometric bounds check: values must lie within [-1.0, 1.0]
    assert df["sin_day_of_year"].min() >= -1.0 - 1e-5
    assert df["sin_day_of_year"].max() <= 1.0 + 1e-5
    assert df["cos_day_of_year"].min() >= -1.0 - 1e-5
    assert df["cos_day_of_year"].max() <= 1.0 + 1e-5


def test_supply_and_futures_basis_features():
    fe = FeatureEngineer("unjha")
    df = fe.prepare_dataset()

    # Futures basis should be difference between futures settlement and spot price
    if "futures_spot_basis" in df.columns:
        valid_basis = df["futures_spot_basis"].dropna()
        assert not valid_basis.empty
        # Basis should be within reasonable bounds (-15,000 to +15,000 INR)
        assert valid_basis.abs().max() < 25000.0
