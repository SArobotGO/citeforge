import os
import tempfile
from pathlib import Path

# Point test suite to an isolated temporary SQLite database before importing app
_TMP_DIR = Path(tempfile.mkdtemp(prefix="citeforge_test_"))
os.environ["CITEFORGE_DATABASE_URL"] = f"sqlite+aiosqlite:///{(_TMP_DIR / 'test.db').as_posix()}"
os.environ["CITEFORGE_UPLOAD_DIR"] = (_TMP_DIR / "uploads").as_posix()
os.environ["CITEFORGE_LLM_PROVIDER"] = "local"

import httpx
import pytest
import pytest_asyncio

from app.database import init_db
from app.main import app


@pytest_asyncio.fixture(scope="session", autouse=True)
async def _prepare_db():
    await init_db()
    yield


@pytest_asyncio.fixture
async def client():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
