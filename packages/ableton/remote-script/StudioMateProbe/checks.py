"""Argument checks shared by every change module. They only read their inputs."""

from __future__ import absolute_import

import re

from .bridge import BridgeError

MAX_NAME = 64


def _require(condition, code, message):
    if not condition:
        raise BridgeError(code, message)


def _number(value, low, high, what):
    _require(isinstance(value, (int, float)) and not isinstance(value, bool) and low <= value <= high,
             "INVALID", "%s out of range" % what)
    return float(value)


def _index(value, what):
    _require(isinstance(value, int) and not isinstance(value, bool) and value >= 0,
             "INVALID", "%s must be a non-negative integer" % what)
    return value


def _name(value):
    _require(value is None or (isinstance(value, str) and 0 < len(value) <= MAX_NAME), "INVALID", "Invalid name")
    return value


def _db_of(text):
    """Parses Live's display ("-6.0 dB", "-inf dB") into a number."""
    if "inf" in text:
        return -1000.0
    found = re.search(r"-?\d+(\.\d+)?", text)
    return float(found.group(0)) if found else None
