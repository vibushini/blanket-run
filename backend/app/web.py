"""Serve the built React SPA from FastAPI (public demo deployment only)."""

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse


def mount_frontend(app: FastAPI, dist_dir: str, api_prefix: str) -> None:
    dist = Path(dist_dir).resolve()
    index = dist / "index.html"
    if not index.is_file():
        raise RuntimeError(f"FRONTEND_DIST_DIR has no index.html: {dist}")
    api_root = api_prefix.strip("/")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if api_root and (full_path == api_root or full_path.startswith(f"{api_root}/")):
            raise HTTPException(status_code=404, detail="Not Found")
        if full_path:
            candidate = (dist / full_path).resolve()
            if candidate.is_file() and dist in candidate.parents:
                return FileResponse(candidate)
        # Client-side routes (e.g. /coordinator/donations) fall back to the SPA shell.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})
