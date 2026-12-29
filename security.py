"""Local hardening: optional password, response headers and search-free access logs."""

import base64
import binascii
import hmac
import logging
import os
import re

from database import ROOT


def password():
    value = os.environ.get("PLATEREADER_PASSWORD", "")
    env = ROOT / ".env"
    if not value and env.is_file():
        for line in env.read_text().splitlines():
            if line.startswith("PLATEREADER_PASSWORD="):
                value = line.partition("=")[2].strip()
    return value


def authorised(header, expected):
    """HTTP Basic with any user name. The browser remembers it for the session."""
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "basic":
        return False
    try:
        given = base64.b64decode(token, validate=True).decode().partition(":")[2]
    except (binascii.Error, UnicodeDecodeError):
        return False
    return hmac.compare_digest(given.encode(), expected.encode())


class Redact(logging.Filter):
    """Registration searches must not end up in the console log."""

    def filter(self, record):
        if record.args:
            record.args = tuple(
                re.sub(r"([?&]q=)[^&\s]*", r"\1***", a) if isinstance(a, str) else a for a in record.args
            )
        return True


HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
}
CSP = (
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; "
    "style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'"
)
