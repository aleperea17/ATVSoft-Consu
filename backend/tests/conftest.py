"""Los tests corren siempre contra una base SQLite temporal.

Sin esto `init_db()` se ata a la base que diga el `.env`: en una compu con el `.env` del
servidor, un test escribiría en producción. Se fija antes de importar nada de `src`.
"""

import os
import sys
import tempfile
from pathlib import Path

_BASE = Path(tempfile.mkdtemp(prefix="webinars-tests-")) / "tests.db"
os.environ["DB_PROVIDER"] = "sqlite"
os.environ["DB_FILENAME"] = str(_BASE)

# `pytest` se corre desde backend/: que `import src` y `import main` funcionen igual.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
