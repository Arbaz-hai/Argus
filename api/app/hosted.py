"""Serve the Next.js interface and authenticated research API on one origin."""
import httpx
from fastapi import FastAPI, Request, Response
from .main import app as api, lifespan
from .google_login import install_google_login

app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)



@app.middleware("http")
async def route_request(request: Request, call_next):
    if request.url.path.startswith("/api/"):
        return await call_next(request)
    async with httpx.AsyncClient(timeout=60, trust_env=False) as client:
        response = await client.request(request.method,
            "http://127.0.0.1:3000" + request.url.path,
            params=request.query_params, headers={"accept":request.headers.get("accept","*/*")})
    return Response(response.content, status_code=response.status_code,
                    headers={k:v for k,v in response.headers.items()
                             if k in {"content-type","cache-control","location","vary"}})


from .routes import assistant, companies, health, research
for module in (health, companies, research, assistant):
    app.include_router(module.router, prefix="/api")

app.include_router(research.ws_router)
install_google_login(app)
