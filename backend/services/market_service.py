"""
Market & Price Data Service for JeeraQuant AI.
Queries DuckDB for historical prices, market spreads, arrivals, and seasonality.
"""

from typing import List, Dict, Any, Optional
from datetime import date, datetime
import pandas as pd
from backend.core.database import db_manager


class MarketService:
    def get_markets(self) -> List[Dict[str, Any]]:
        con = db_manager.get_connection()
        try:
            return con.execute("""
                SELECT market_id, name, state, state_code, district, is_primary_benchmark,
                       market_type, latitude, longitude
                FROM markets
                ORDER BY is_primary_benchmark DESC, name ASC
            """).fetchdf().to_dict(orient="records")
        finally:
            con.close()

    def get_latest_price(self, market_id: str = "unjha") -> Dict[str, Any]:
        con = db_manager.get_connection()
        try:
            df = con.execute("""
                SELECT trade_date, modal_price, min_price, max_price, arrival_quantity
                FROM mandi_prices
                WHERE market_id = ?
                ORDER BY trade_date DESC
                LIMIT 2
            """, (market_id.lower(),)).fetchdf()

            if df.empty:
                return {
                    "market_id": market_id,
                    "market_name": market_id.capitalize(),
                    "trade_date": str(date.today()),
                    "modal_price": 0.0,
                    "prev_modal_price": None,
                    "change_inr": 0.0,
                    "change_pct": 0.0,
                    "min_price": None,
                    "max_price": None,
                    "arrival_quantity": 0.0
                }

            curr = df.iloc[0]
            curr_p = float(curr["modal_price"])
            prev_p = float(df.iloc[1]["modal_price"]) if len(df) > 1 else curr_p

            change_inr = round(curr_p - prev_p, 2)
            change_pct = round((change_inr / prev_p) * 100.0, 2) if prev_p > 0 else 0.0

            m_info = con.execute("SELECT name FROM markets WHERE market_id = ?", (market_id.lower(),)).fetchone()
            name = m_info[0] if m_info else market_id.capitalize()

            return {
                "market_id": market_id,
                "market_name": name,
                "trade_date": str(curr["trade_date"]),
                "modal_price": curr_p,
                "prev_modal_price": prev_p,
                "change_inr": change_inr,
                "change_pct": change_pct,
                "min_price": float(curr["min_price"]) if pd.notna(curr["min_price"]) else None,
                "max_price": float(curr["max_price"]) if pd.notna(curr["max_price"]) else None,
                "arrival_quantity": float(curr["arrival_quantity"]) if pd.notna(curr["arrival_quantity"]) else 0.0,
                "currency": "INR",
                "unit": "quintal"
            }
        finally:
            con.close()

    def get_historical_prices(
        self,
        market_id: str = "unjha",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        limit: Optional[int] = None
    ) -> List[Dict[str, Any]]:
        con = db_manager.get_connection()
        try:
            base_query = """
                SELECT trade_date, modal_price, min_price, max_price, arrival_quantity, source_name
                FROM mandi_prices
                WHERE market_id = ?
            """
            params: List[Any] = [market_id.lower()]
            if start_date:
                base_query += " AND trade_date >= ?"
                params.append(start_date)
            if end_date:
                base_query += " AND trade_date <= ?"
                params.append(end_date)

            if limit and limit > 0:
                query = f"""
                    SELECT trade_date, modal_price, min_price, max_price, arrival_quantity, source_name
                    FROM (
                        {base_query}
                        ORDER BY trade_date DESC
                        LIMIT ?
                    ) sub
                    ORDER BY trade_date ASC
                """
                params.append(limit)
            else:
                query = base_query + " ORDER BY trade_date ASC"

            df = con.execute(query, tuple(params)).fetchdf()
            if df.empty:
                return []
            df["trade_date"] = df["trade_date"].astype(str)
            return df.fillna("").to_dict(orient="records")
        finally:
            con.close()

    def get_market_intelligence(self) -> Dict[str, Any]:
        """
        Calculates cross-mandi spreads, seasonal monthly averages, and futures basis.
        """
        con = db_manager.get_connection()
        try:
            # 1. Latest prices across all markets
            latest_all = con.execute("""
                SELECT m.name as market_name, m.market_id, p.trade_date, p.modal_price, p.arrival_quantity
                FROM mandi_prices p
                JOIN markets m ON p.market_id = m.market_id
                WHERE (p.market_id, p.trade_date) IN (
                    SELECT market_id, MAX(trade_date) FROM mandi_prices GROUP BY market_id
                )
                ORDER BY p.modal_price DESC
            """).fetchdf()

            # Benchmark (Unjha) latest price
            unjha_row = latest_all[latest_all["market_id"] == "unjha"]
            unjha_price = float(unjha_row["modal_price"].iloc[0]) if not unjha_row.empty else 22000.0

            latest_all["spread_vs_unjha"] = latest_all["modal_price"] - unjha_price
            latest_all["trade_date"] = latest_all["trade_date"].astype(str)

            # 2. Seasonality by month
            seasonality = con.execute("""
                SELECT EXTRACT(MONTH FROM trade_date) as month_num,
                       ROUND(AVG(modal_price), 2) as avg_price,
                       ROUND(AVG(arrival_quantity), 1) as avg_arrivals
                FROM mandi_prices
                WHERE market_id = 'unjha'
                GROUP BY month_num
                ORDER BY month_num ASC
            """).fetchdf()
            months_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
            seasonality["month_name"] = seasonality["month_num"].apply(lambda m: months_names[int(m)-1])

            # 3. YoY Price Trends
            yoy = con.execute("""
                SELECT EXTRACT(YEAR FROM trade_date) as year_num,
                       ROUND(MIN(modal_price), 2) as min_price,
                       ROUND(AVG(modal_price), 2) as avg_price,
                       ROUND(MAX(modal_price), 2) as max_price
                FROM mandi_prices
                WHERE market_id = 'unjha'
                GROUP BY year_num
                ORDER BY year_num ASC
            """).fetchdf()

            return {
                "latest_markets": latest_all.to_dict(orient="records"),
                "seasonality_monthly": seasonality.to_dict(orient="records"),
                "yoy_trends": yoy.to_dict(orient="records")
            }
        finally:
            con.close()


market_service = MarketService()
