"""Read only the MiniMax Token Plan quota, without issuing a model request."""

import json
import math
import os
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.request import HTTPRedirectHandler, Request, build_opener

QUOTA_URL = 'https://www.minimax.io/v1/token_plan/remains'
LOCK = Lock()
CACHE = None
CHECKED_AT = float('-inf')
CONFIRMED_AT = float('-inf')


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def api_key():
    if key := os.environ.get('MINIMAX_API_KEY', '').strip():
        return key
    env_file = Path.home() / '.hermes' / '.env'
    for line in env_file.read_text().splitlines():
        name, _, value = line.partition('=')
        if name.strip() == 'MINIMAX_API_KEY':
            return value.strip().strip('"\'')
    return ''


def parse_windows(payload):
    if payload.get('base_resp', {}).get('status_code') != 0:
        raise ValueError('Quota request unsuccessful')
    general = next(row for row in payload['model_remains'] if row.get('model_name') == 'general')
    windows = []
    for name, period, reset_key in (
        ('5-hour limit', 'interval', 'end_time'),
        ('Weekly limit', 'weekly', 'weekly_end_time'),
    ):
        remaining = general.get(f'current_{period}_remaining_percent')
        if type(remaining) not in (int, float) or not math.isfinite(remaining) or not 0 <= remaining <= 100:
            continue
        reset = general.get(reset_key)
        windows.append({
            'name': name,
            'usedPercent': 100 - remaining,
            'resetsAt': reset if type(reset) is int and 0 < reset <= 253402300799999 else None,
        })
    if not windows:
        raise ValueError('No MiniMax usage windows available')
    return windows


def usage():
    global CACHE, CHECKED_AT, CONFIRMED_AT
    with LOCK:
        if monotonic() - CHECKED_AT >= 60:
            try:
                key = api_key()
                if not key:
                    raise ValueError('No MiniMax key configured')
                request = Request(QUOTA_URL, headers={'Authorization': f'Bearer {key}', 'Accept': 'application/json'})
                with build_opener(NoRedirect()).open(request, timeout=6) as response:
                    windows = parse_windows(json.load(response))
                CONFIRMED_AT = monotonic()
                CACHE = {'state': 'live', 'windows': windows}
            except (OSError, ValueError, TypeError, KeyError, AttributeError, StopIteration):
                if CACHE and monotonic() - CONFIRMED_AT <= 900:
                    CACHE = {**CACHE, 'state': 'cached'}
                else:
                    CACHE = {'state': 'unavailable', 'windows': []}
            finally:
                CHECKED_AT = monotonic()
        return CACHE
