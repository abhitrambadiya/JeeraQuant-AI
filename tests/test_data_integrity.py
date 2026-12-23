"""
Automated Data Integrity and Schema Verification Tests for JeeraQuant AI.
Ensures zero fabricated data, valid price bounds, and duplicate-free analytical storage.
"""

import pytest
import pandas as pd
from backend.core.database import db_manager


def test_database_connection():
    con = db_manager.get_connection()
    try:
        tables = con.execute("SHOW TABLES").fetchall()
        table_names = [t[0] for t in tables]
        assert "mandi_prices" in table_names
        assert "futures_daily_prices" in table_names
        assert "weather_daily" in table_names
        assert "markets" in table_names
        assert "forecast_runs" in table_names
    finally:
        con.close()


def test_mandi_prices_bounds_and_validity():
    con = db_manager.get_connection()
    try:
        # Check no negative or zero modal prices
        invalid_p = con.execute("SELECT COUNT(*) FROM mandi_prices WHERE modal_price <= 0").fetchone()[0]
        assert invalid_p == 0, f"Found {invalid_p} non-positive modal prices in mandi_prices"

        # Check min <= modal <= max where min and max are recorded
        bounds_violations = con.execute("""
            SELECT COUNT(*) FROM mandi_prices 
            WHERE min_price IS NOT NULL AND max_price IS NOT NULL 
              AND (modal_price < min_price OR modal_price > max_price)
        """).fetchone()[0]
        assert bounds_violations == 0, f"Found {bounds_violations} price boundary violations"

        # Check Unjha benchmark has continuous historical series
        unjha_count = con.execute("SELECT COUNT(*) FROM mandi_prices WHERE market_id = 'unjha'").fetchone()[0]
        assert unjha_count > 500, f"Expected > 500 records for Unjha benchmark, got {unjha_count}"
    finally:
        con.close()


def test_no_duplicate_dates_per_mandi():
    con = db_manager.get_connection()
    try:
        duplicates = con.execute("""
            SELECT market_id, trade_date, COUNT(*) as c
            FROM mandi_prices
            GROUP BY market_id, trade_date
            HAVING c > 1
        """).fetchdf()
        assert duplicates.empty, f"Found {len(duplicates)} duplicate date records in mandi_prices"
    finally:
        con.close()


def test_weather_data_consistency():
    con = db_manager.get_connection()
    try:
        w_count = con.execute("SELECT COUNT(*) FROM weather_daily").fetchone()[0]
        assert w_count > 1000, f"Expected > 1000 weather records, got {w_count}"

        # Temperatures should be realistic for Gujarat/Rajasthan (-5C to 55C)
        temp_errs = con.execute("""
            SELECT COUNT(*) FROM weather_daily
            WHERE temp_max > 55.0 OR temp_min < -5.0
        """).fetchone()[0]
        assert temp_errs == 0, f"Found {temp_errs} extreme temperature outliers"
    finally:
        con.close()
