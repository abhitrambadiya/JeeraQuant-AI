import sys
import traceback
from datetime import datetime

print("Starting test_pipeline.py", flush=True)

try:
    from ml.training_pipeline import TrainingPipeline
    tp = TrainingPipeline('unjha')
    print("Calling run_full_pipeline...", flush=True)
    res = tp.run_full_pipeline()
    print("FINISHED PIPELINE!", flush=True)
    print("Forecast Run ID:", res.get("forecast_run_id"), flush=True)
    print("90-Day:", res.get("forecasts", {}).get(90), flush=True)
except Exception as e:
    print("EXCEPTION IN PIPELINE:", e, flush=True)
    traceback.print_exc()
