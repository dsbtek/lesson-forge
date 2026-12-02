"""Validate shared protocol-fixtures JSON files against Pydantic models."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from inkroom.protocol import parse_inbound_message

FIXTURES_DIR = Path(__file__).resolve().parents[2] / "protocol-fixtures"


def test_valid_protocol_fixtures():
    raw_list = json.loads((FIXTURES_DIR / "valid_messages.json").read_text())
    assert len(raw_list) > 0
    for item in raw_list:
        parsed = parse_inbound_message(item)
        assert parsed.type == item["type"]


def test_invalid_protocol_fixtures():
    raw_list = json.loads((FIXTURES_DIR / "invalid_messages.json").read_text())
    assert len(raw_list) > 0
    for entry in raw_list:
        with pytest.raises((ValidationError, ValueError)):
            parse_inbound_message(entry["message"])
