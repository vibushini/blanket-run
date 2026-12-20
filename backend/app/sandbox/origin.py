"""Strict origin and client-address parsing for the public sandbox (no application imports).

``normalize_origin`` returns ``scheme://host[:port]`` (lower-case, default port dropped) or None.
Anything that is not a plain http(s) origin - ``null``, credentials, paths, queries, fragments,
bad ports, control characters - is rejected, so comparisons are exact on scheme, host and port.
"""

from __future__ import annotations

import ipaddress
from urllib.parse import SplitResult, urlsplit

_DEFAULT_PORTS = {"http": 80, "https": 443}


def _split(value: str) -> SplitResult | None:
    if not value or len(value) > 2048 or any(ord(ch) < 0x21 or ord(ch) == 0x7F for ch in value):
        return None
    try:
        parts = urlsplit(value)
        port = parts.port  # raises ValueError for a non-numeric or out-of-range port
    except ValueError:
        return None
    if parts.scheme.lower() not in _DEFAULT_PORTS or not parts.hostname:
        return None
    if parts.username is not None or parts.password is not None:
        return None
    if port == 0:
        return None
    return parts


def _format(parts: SplitResult) -> str:
    scheme = parts.scheme.lower()
    host = (parts.hostname or "").lower()
    if ":" in host:  # IPv6 literal
        host = f"[{host}]"
    port = parts.port
    if port is None or port == _DEFAULT_PORTS[scheme]:
        return f"{scheme}://{host}"
    return f"{scheme}://{host}:{port}"


def normalize_origin(value: str | None) -> str | None:
    """Normalise an Origin header or configured origin; None if it is not a bare http(s) origin."""
    if value is None:
        return None
    parts = _split(value.strip())
    if parts is None or parts.path not in ("", "/") or parts.query or parts.fragment:
        return None
    if value.strip().endswith("?") or value.strip().endswith("#"):
        return None
    return _format(parts)


def origin_of_url(value: str | None) -> str | None:
    """Origin (scheme://host[:port]) of a full URL such as a Referer header, or None."""
    if value is None:
        return None
    parts = _split(value.strip())
    return None if parts is None else _format(parts)


def origin_for_host(scheme: str, host_header: str | None) -> str | None:
    """Origin that a browser would send for a page served at ``scheme://<Host header>``."""
    if not host_header or "/" in host_header or "@" in host_header or "," in host_header:
        return None
    return normalize_origin(f"{scheme}://{host_header.strip()}")


def client_bucket(address: str | None) -> str | None:
    """Rate-limit key for an IP address: the address itself for IPv4, its /64 for IPv6."""
    if not address:
        return None
    candidate = address.strip()
    if candidate.startswith("[") and "]" in candidate:  # "[2001:db8::1]:443"
        candidate = candidate[1 : candidate.index("]")]
    elif candidate.count(":") == 1:  # "203.0.113.7:5000"
        candidate = candidate.split(":", 1)[0]
    try:
        ip = ipaddress.ip_address(candidate)
    except ValueError:
        return None
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            return str(ip.ipv4_mapped)
        return str(ipaddress.IPv6Network(f"{ip}/64", strict=False))
    return str(ip)
