"""The only code allowed to change the Live Set. Optional: without this file the script reads only.

Authorization, checked here for every change, whoever sends it:
1. Pairing. StudioMate Desktop asks to pair; Live shows a one-time code in its status bar; the
   person types it in the app. The code never travels through the socket, the log or any reply.
2. The app then hands over a random key that lives only in this object's memory: it is never
   written to disk and is forgotten when Live closes, the script reloads or writing is locked.
3. Each change is signed with that key and bound to this Live session, an expiry, a unique id
   and the state the person approved. The transport token alone authorizes nothing.

Only three changes exist: tempo, append an empty MIDI track, empty MIDI clip in a free slot.
"""

from __future__ import absolute_import

import hashlib
import hmac
import json
import os
import time

from .bridge import BridgeError

PAIRING_SECONDS = 120
REPAINT_SECONDS = 1.0
CODE_ATTEMPTS = 3
FAILED_PAIRINGS_ALLOWED = 3
MAX_CHANGE_SECONDS = 60
REMEMBERED_CHANGES = 256
TEMPO_RANGE = (20.0, 999.0)
MAX_CLIP_BEATS = 1024.0
MAX_NAME = 64
# Tracks Live allows per edition (audio and MIDI together); unknown editions are not limited here.
TRACK_LIMITS = {"Lite": 8, "Intro": 16}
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

    # --- Pairing ---

    def key_id(self):
        return self._key_id

    def status(self):
        return {"paired": self._key is not None, "keyId": self._key_id, "pairing": self._pending() is not None}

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
                self._show("StudioMate: emparejamiento cancelado")
            raise BridgeError("WRONG_CODE", "Wrong code")

        self._pairing = None
        self._key = key_bytes
        self._key_id = os.urandom(6).hex()
        self._show("StudioMate: emparejado. La app ya puede proponer cambios.")
        return {"keyId": self._key_id, "sessionId": self._session_id}

    def lock(self):
        """Anyone may lock: it only removes the ability to write."""
        was_paired = self._key is not None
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

    def write(self, params):
        payload_text, mac = params.get("payload"), params.get("mac")
        _require(self._key is not None, "NOT_PAIRED", "StudioMate Desktop is not paired with Live")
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

        actions = {
            "set_tempo": self._set_tempo,
            "create_midi_track": self._create_midi_track,
            "create_midi_clip": self._create_midi_clip,
        }
        _require(method in actions, "UNSUPPORTED", "Unknown change")
        self._require_stopped()

        song = self._song()
        song.begin_undo_step()
        try:
            result = actions[method](song, args)
        finally:
            song.end_undo_step()
        self._applied = self._applied[-REMEMBERED_CHANGES:] + [(request_id, digest, result)]
        return dict(result, replayed=False)

    def was_applied(self, params):
        request_id = params.get("requestId")
        return {"applied": any(applied_id == request_id for applied_id, _, _ in self._applied)}

    def _require_stopped(self):
        song = self._song()
        _require(not song.is_playing, "CONFLICT", "Stop the transport first")
        recording = getattr(song, "record_mode", False) or getattr(song, "session_record", False)
        _require(not recording, "CONFLICT", "Stop recording first")

    # Every check runs in the same main-thread call that applies the change.

    def _set_tempo(self, song, args):
        tempo, expected = args.get("tempo"), args.get("expectedTempo")
        low, high = TEMPO_RANGE
        for value in (tempo, expected):
            _require(isinstance(value, (int, float)) and not isinstance(value, bool) and low <= value <= high,
                     "INVALID", "Tempo out of range")
        _require(abs(song.tempo - expected) < 0.001, "CONFLICT", "The tempo changed in Live")
        song.tempo = float(tempo)
        return {"tempo": song.tempo}

    def _create_midi_track(self, song, args):
        expected_ids = args.get("expectedTrackIds")
        name = args.get("name")
        current = [self._track_id(track, "index-%d" % i) for i, track in enumerate(song.tracks)]
        _require(expected_ids == current, "CONFLICT", "The tracks changed in Live")
        _require(name is None or (isinstance(name, str) and 0 < len(name) <= MAX_NAME), "INVALID", "Invalid name")
        limit = TRACK_LIMITS.get(self._variant())
        _require(limit is None or len(current) < limit, "LIMIT", "This Live edition allows %s tracks" % limit)

        index = len(current)
        song.create_midi_track(index)
        created_track = song.tracks[index]
        if name is not None:
            created_track.name = name
        return {"trackId": self._track_id(created_track, "index-%d" % index), "index": index}

    def _create_midi_clip(self, song, args):
        track_id, slot_index, beats = args.get("trackId"), args.get("slotIndex"), args.get("lengthBeats")
        name = args.get("name")
        _require(isinstance(slot_index, int) and not isinstance(slot_index, bool) and slot_index >= 0,
                 "INVALID", "slotIndex must be a non-negative integer")
        _require(isinstance(beats, (int, float)) and 0 < beats <= MAX_CLIP_BEATS, "INVALID", "Invalid length")
        _require(name is None or (isinstance(name, str) and 0 < len(name) <= MAX_NAME), "INVALID", "Invalid name")
        tracks = [t for i, t in enumerate(song.tracks) if self._track_id(t, "index-%d" % i) == track_id]
        _require(len(tracks) == 1, "NOT_FOUND", "Track not found")
        track = tracks[0]
        _require(getattr(track, "has_midi_input", False) and not getattr(track, "is_foldable", False),
                 "CONFLICT", "MIDI clips can only be created on MIDI tracks")
        slots = list(track.clip_slots)
        _require(slot_index < len(slots), "NOT_FOUND", "Clip slot not found")
        slot = slots[slot_index]
        _require(not slot.has_clip, "CONFLICT", "That clip slot is not empty")

        slot.create_clip(float(beats))
        created_clip = slot.clip
        if name is not None:
            created_clip.name = name
        return {"trackId": track_id, "slotIndex": slot_index, "lengthBeats": created_clip.length}

    def _variant(self):
        try:
            return self._application().get_variant()
        except Exception:
            return None
