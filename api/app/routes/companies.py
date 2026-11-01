from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Company
from ..schemas import CompanyRead, CompanySearchResponse
from ..services.repository import ensure_demo_companies

router = APIRouter(prefix="/companies", tags=["companies"])


@router.get("/search", response_model=CompanySearchResponse)
def search_companies(
    q: str = Query(min_length=1, max_length=100), db: Session = Depends(get_db)
) -> CompanySearchResponse:
    ensure_demo_companies(db)
    pattern = f"%{q.strip()}%"
    results = db.scalars(
        select(Company)
        .where(or_(Company.legal_name.ilike(pattern), Company.ticker.ilike(pattern), Company.cik.ilike(pattern)))
        .order_by(Company.legal_name)
        .limit(10)
    ).all()
    return CompanySearchResponse(results=[CompanyRead.model_validate(company) for company in results])
