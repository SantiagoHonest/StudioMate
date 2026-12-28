"""The only code allowed to change the Live Set. Optional: without this file the script reads only.

Authorization, checked here for every change, whoever sends it:
1. Pairing. StudioMate Desktop asks to pair; Live shows a one-time code in its status bar; the
   person types it in the app. The code never travels through the socket, the log or any reply.
2. The app then hands over a random key that lives only in Live's memory: it is never written
   to disk and is forgotten when Live closes, when writing is locked, after TRUST_MAX_SECONDS, or
   when the script stays unloaded longer than ADOPT_SECONDS. Opening another set within the same
   Live process keeps it (0.3.1): Live creates a new script instance with a new session id, and
   the app rebinds to it; nothing approved for the old set carries over.
3. Each change is signed with that key and bound to this Live session, an expiry, a unique id
   and the state the person approved. The transport token alone authorizes nothing.

The changes themselves, each a named function with its own checks, live in changes.py.
"""

from __future__ import absolute_import

import hashlib
import hmac
import json
import os
import time

from .bridge import BridgeError
from .changes import NEEDS_STOPPED, Changes

PAIRING_SECONDS = 120
REPAINT_SECONDS = 1.0
CODE_ATTEMPTS = 3
FAILED_PAIRINGS_ALLOWED = 3
MAX_CHANGE_SECONDS = 60
REMEMBERED_CHANGES = 256
# Trust between this Live process and the app, kept across sets (not across Live restarts).
TRUST_MAX_SECONDS = 12 * 3600
# A new instance may take over the trust only this soon after the last one let it go: opening a
# set takes about a second; switching the script off and on later asks for a new code.
ADOPT_SECONDS = 30
# Shown with the code so the person can check that the app started this pairing.
WORDS = (
    "ROBLE", "CIERVO", "LAGO", "FARO", "MIMBRE", "COMETA", "ARCE", "BRUMA",
    "CANELA", "DUNA", "ESPIGA", "GLACIAR", "HIEDRA", "JAZMIN", "LINCE", "MAREA",
    "NIEBLA", "OLIVO", "PERLA", "RIBERA", "SALVIA", "TREBOL", "VALLE", "ZAFIRO",
)


def _random_int(limit):
    return int.from_bytes(os.urandom(8), "big") % limit


def _intent_digest(method, args):
    """What the change means, without the state it expects: a retry expects a newer state."""
    intent = dict((key, value) for key, value in args.items() if not key.startswith("expected"))
    return hashlib.sha256(json.dumps([method, intent], sort_keys=True).encode("utf-8")).hexdigest()


def _require(condition, code, message):
    if not condition:
        raise BridgeError(code, message)


# Module level, so it outlives a script instance: Live keeps the module imported while its
# process runs. Never written anywhere; `holders` counts the instances using it.
_TRUST = {"key": None, "key_id": None, "paired_at": None, "released_at": None, "holders": 0}


def _forget_trust():
    key = _TRUST["key"]
    _TRUST.update({"key": None, "key_id": None, "paired_at": None, "released_at": None, "holders": 0})
    return key is not None


def _trust_is_valid(now):
    if _TRUST["key"] is None or now - _TRUST["paired_at"] > TRUST_MAX_SECONDS:
        return False
    released = _TRUST["released_at"]
    return _TRUST["holders"] > 0 or (released is not None and now - released <= ADOPT_SECONDS)


class Writer(object):
    def __init__(self, song, application, track_id, session_id, show_message):
        self._song = song
        self._application = application
        self._track_id = track_id
        self._session_id = session_id
        self._show = show_message
        self._key = None
        self._key_id = None
        self._pairing = None
        self._failed_pairings = 0
        self._applied = []  # (request id, payload digest, result)
        self._changes = Changes(song, application, track_id, self._variant)
        self._adopt_trust()

    def _adopt_trust(self):
        """Another set in the same Live process: keep the app's trust, under this new session."""
        now = time.monotonic()
        if not _trust_is_valid(now):
            _forget_trust()
            return
        self._key = _TRUST["key"]
        self._key_id = _TRUST["key_id"]
        _TRUST["holders"] += 1
        _TRUST["released_at"] = None
        self._show("StudioMate: escritura conectada para este proyecto. "
                   "Pulsa Bloquear en la app si no la quieres.")

    def release(self):
        """This instance goes away (another set, script unloaded): the trust stays a short while."""
        if self._key is not None and self._key_id == _TRUST["key_id"]:
            _TRUST["holders"] = max(0, _TRUST["holders"] - 1)
            if _TRUST["holders"] == 0:
                _TRUST["released_at"] = time.monotonic()
        self._key = None
        self._key_id = None
        self._pairing = None

    # --- Pairing ---

    def key_id(self):
        self._current_key()
        return self._key_id

    def status(self):
        paired = self._current_key() is not None
        return {"paired": paired, "keyId": self._key_id, "pairing": self._pending() is not None}

    def pair_begin(self, connection_id):
        _require(self._failed_pairings < FAILED_PAIRINGS_ALLOWED, "LOCKED",
                 "Too many failed pairings: reselect StudioMateProbe in Live to try again")
        _require(self._pending() is None, "BUSY", "Another pairing is in progress")
        code = "%06d" % _random_int(1000000)
        word = WORDS[_random_int(len(WORDS))]
        self._pairing = {
            "connection": connection_id,
            "digest": hashlib.sha256(code.encode("ascii")).hexdigest(),
            "word": word,
            "expires": time.monotonic() + PAIRING_SECONDS,
            "attempts": 0,
            # Kept only to repaint the status bar, which other Live messages overwrite.
            # No method returns it and it goes when the pairing ends.
            "message": "StudioMate: codigo de emparejamiento %s %s   palabra: %s"
            % (code[:3], code[3:], word.upper()),
            "shown": None,  # monotonic time of the last repaint
        }
        self.tick()
        return {"word": word, "expiresIn": PAIRING_SECONDS}

    def tick(self):
        """Called on every display update: keeps the code readable while the pairing lasts."""
        if self._pairing is None:
            return
        now = time.monotonic()
        if self._pending() is None:
            self._show("StudioMate: el codigo caduco. Pulsa Emparejar otra vez en la app.")
        elif self._pairing["shown"] is None or now - self._pairing["shown"] >= REPAINT_SECONDS:
            self._pairing["shown"] = now
            self._show(self._pairing["message"])

    def pair_finish(self, connection_id, params):
        pairing = self._pending()
        _require(pairing is not None, "NOT_FOUND", "No pairing in progress")
        _require(pairing["connection"] == connection_id, "NOT_FOUND", "No pairing in progress")
        code, key = params.get("code"), params.get("key")
        _require(isinstance(code, str) and isinstance(key, str) and len(key) == 64,
                 "INVALID", "code and a 32-byte hex key are required")
        try:
            key_bytes = bytes.fromhex(key)
        except ValueError:
            raise BridgeError("INVALID", "key must be hex")

        pairing["attempts"] += 1
        digest = hashlib.sha256(code.encode("utf-8")).hexdigest()
        if not hmac.compare_digest(digest, pairing["digest"]):
            if pairing["attempts"] >= CODE_ATTEMPTS:
                self._pairing = None
                self._failed_pairings += 1
                # Someone is guessing: the existing trust goes too, for every set.
                _forget_trust()
                self._key = None
                self._key_id = None
                self._show("StudioMate: emparejamiento cancelado")
            raise BridgeError("WRONG_CODE", "Wrong code")

        self._pairing = None
        self._key = key_bytes
        self._key_id = os.urandom(6).hex()
        # A new pairing replaces any older trust; this instance is its only holder.
        _TRUST.update({"key": key_bytes, "key_id": self._key_id, "paired_at": time.monotonic(),
                       "released_at": None, "holders": 1})
        self._show("StudioMate: emparejado. La app ya puede proponer cambios.")
        return {"keyId": self._key_id, "sessionId": self._session_id}

    def lock(self):
        """Anyone may lock: it only removes the ability to write, for every set."""
        was_paired = _forget_trust() or self._key is not None
        self._key = None
        self._key_id = None
        self._pairing = None
        if was_paired:
            self._show("StudioMate: escritura bloqueada")
        return {"locked": True}

    def _pending(self):
        """The pairing in progress, or None once it has expired."""
        if self._pairing is not None and time.monotonic() > self._pairing["expires"]:
            self._pairing = None
        return self._pairing

    # --- Changes ---

    def _current_key(self):
        """The key, unless it was locked elsewhere, replaced by a new pairing, or is too old."""
        if self._key is None:
            return None
        if _TRUST["key_id"] != self._key_id or not _trust_is_valid(time.monotonic()):
            self._key = None
            self._key_id = None
        return self._key

    def write(self, params):
        payload_text, mac = params.get("payload"), params.get("mac")
        _require(self._current_key() is not None, "NOT_PAIRED",
                 "StudioMate Desktop is not paired with Live")
        _require(isinstance(payload_text, str) and isinstance(mac, str), "INVALID", "Signed change required")
        expected = hmac.new(self._key, payload_text.encode("utf-8"), hashlib.sha256).hexdigest()
        _require(hmac.compare_digest(expected, mac), "UNAUTHORIZED_CHANGE", "Invalid signature")

        payload = json.loads(payload_text)
        _require(isinstance(payload, dict), "INVALID", "Invalid change")
        _require(payload.get("sessionId") == self._session_id, "CONFLICT", "Signed for another Live session")
        _require(payload.get("keyId") == self._key_id, "CONFLICT", "Signed for another pairing")
        expires = payload.get("expiresAt")
        now = time.time()
        _require(isinstance(expires, (int, float)) and now <= expires <= now + MAX_CHANGE_SECONDS,
                 "EXPIRED", "The change expired")

        request_id = payload.get("requestId")
        _require(isinstance(request_id, str) and 8 <= len(request_id) <= 128, "INVALID", "requestId required")
        method, args = payload.get("method"), payload.get("args")
        _require(isinstance(args, dict), "INVALID", "args required")
        digest = _intent_digest(method, args)
        for applied_id, applied_digest, result in self._applied:
            if applied_id == request_id:
                _require(applied_digest == digest, "CONFLICT", "requestId was used for another change")
                return dict(result, replayed=True)

        action = self._changes.actions.get(method)
        _require(action is not None, "UNSUPPORTED", "Unknown change")
        self._require_ready(method, args)

        song = self._song()
        song.begin_undo_step()
        try:
            result = action(song, args)
        finally:
            song.end_undo_step()
        self._applied = self._applied[-REMEMBERED_CHANGES:] + [(request_id, digest, result)]
        return dict(result, replayed=False)

    def change_names(self):
        return sorted(self._changes.actions)

    def was_applied(self, params):
        request_id = params.get("requestId")
        return {"applied": any(applied_id == request_id for applied_id, _, _ in self._applied)}

    def _require_ready(self, method, args):
        song = self._song()
        recording = getattr(song, "record_mode", False) or getattr(song, "session_record", False)
        stopping = method == "stop_all" or (method == "transport" and args.get("action") == "stop")
        _require(not recording or stopping, "CONFLICT", "Stop recording first")
        _require(not (song.is_playing and method in NEEDS_STOPPED), "CONFLICT", "Stop the transport first")

    def _variant(self):
        try:
            return self._application().get_variant()
        except Exception:
            return None
