import asyncio
import logging
import os
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from lib.bootstrap import run_migrations_and_bootstrap  # noqa: E402
from lib.db import client, ensure_indexes  # noqa: E402
from routers import admin, auth, dashboard, learning, offline, presence, settings, superadmin  # noqa: E402
from services.integration_config import load_integration_config  # noqa: E402


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await load_integration_config()
    except Exception as exc:
        logging.getLogger(__name__).error("load_integration_config failed at startup: %s", exc)
    try:
        await run_migrations_and_bootstrap()
    except Exception as exc:
        logging.getLogger(__name__).error("bootstrap failed at startup: %s", exc)
    app.state.index_task = asyncio.create_task(ensure_indexes())
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan, title="LMS THI API")
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "LMS THI API"}


api_router.include_router(auth.router)
api_router.include_router(learning.router)
api_router.include_router(admin.router)
api_router.include_router(dashboard.router)
api_router.include_router(settings.router)
api_router.include_router(offline.router)
api_router.include_router(presence.router)
api_router.include_router(superadmin.router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')

app.include_router(api_router)
