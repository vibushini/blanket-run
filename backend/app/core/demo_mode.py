"""Read-only guard for the public demo deployment.

Only active when PUBLIC_DEMO_MODE=true. Local development keeps every write operation.
"""

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

READ_ONLY_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
PUBLIC_DEMO_READ_ONLY_CODE = "PUBLIC_DEMO_READ_ONLY"
PUBLIC_DEMO_READ_ONLY_MESSAGE = (
    "This public Blanket Run demo is read-only. Submissions and coordinator actions are "
    "disabled here; run the project locally to try the full workflow."
)


class PublicDemoReadOnlyMiddleware:
    """Reject every state-changing HTTP request before it reaches any route."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"].upper() not in READ_ONLY_METHODS:
            response = JSONResponse(
                status_code=403,
                content={
                    "detail": {
                        "code": PUBLIC_DEMO_READ_ONLY_CODE,
                        "message": PUBLIC_DEMO_READ_ONLY_MESSAGE,
                    }
                },
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)
