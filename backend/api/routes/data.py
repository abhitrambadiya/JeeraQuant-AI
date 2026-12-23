"""
Data Explorer, Quality, & Provider Status Endpoints.
"""

from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Query, HTTPException, UploadFile, File, Form
from backend.services.data_service import data_service
from backend.services.connectors.local_importer import LocalFileImporter
from backend.services.connectors.datagov import DataGovConnector
from backend.jobs.scheduler import run_daily_sync
import os
import shutil

router = APIRouter(tags=["Data Explorer & Sources"])


@router.post("/data/sync")
def trigger_data_sync() -> Dict[str, Any]:
    """Triggers an immediate incremental sync from Data.gov.in and Open-Meteo."""
    return run_daily_sync()


@router.get("/data/sources/datagov/test")
def test_datagov_connection() -> Dict[str, Any]:
    """Tests whether DATAGOV_API_KEY is configured and accepted by data.gov.in."""
    return DataGovConnector().test_connection()


@router.get("/data/datasets")
def get_datasets() -> List[Dict[str, Any]]:
    return data_service.get_datasets_overview()


@router.get("/data/records")
def get_records(
    dataset_name: str = Query("mandi_prices", description="Dataset name"),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    search: Optional[str] = Query(None)
) -> Dict[str, Any]:
    return data_service.get_dataset_records(
        dataset_name=dataset_name,
        limit=limit,
        offset=offset,
        search=search
    )


@router.get("/data/quality")
def get_data_quality() -> Dict[str, Any]:
    return data_service.get_data_quality_report()


@router.get("/data/sources")
def get_data_sources() -> List[Dict[str, Any]]:
    return data_service.get_sources_status()


@router.post("/data/import")
async def import_file(
    file: UploadFile = File(...),
    dataset_type: str = Form("mandi_prices")
) -> Dict[str, Any]:
    importer = LocalFileImporter()
    dest_path = os.path.join(importer.imports_dir, file.filename)
    with open(dest_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    try:
        preview = importer.preview_file(dest_path)
        commit_res = importer.ingest_prices_file(dest_path)
        return {
            "status": "SUCCESS",
            "filename": file.filename,
            "preview": preview,
            "ingested_count": commit_res["ingested_count"]
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
