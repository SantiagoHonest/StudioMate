"""Read-only access to the Live Object Model. Nothing here assigns or calls a mutator.

Every property is read defensively: what a given Live build does not expose comes
back as None instead of failing.
"""

from __future__ import absolute_import

import platform
import socket
import sys
import uuid

from .bridge import PROTOCOL_VERSION, BridgeError
from .live_state import LiveState

MAX_NAME = 128
MAX_PAGE = 50
MAX_ITEMS = 64
MAX_NOTES = 256
MAX_PATH = 8
# A library search visits at most this many items in one main-thread call.
MAX_VISITED = 1500
MAX_SEARCH_DEPTH = 4
MAX_MATCHES = 30
BROWSER_CATEGORIES = (
    "sounds",
    "drums",
    "instruments",
    "audio_effects",
    "midi_effects",
    "max_for_live",
    "plugins",
    "clips",
    "samples",
    "packs",
    "user_library",
)
DEVICE_TYPES = {1: "instrument", 2: "audio_effect", 4: "midi_effect"}


def _get(target, attribute, default=None):
    try:
        return getattr(target, attribute)
    except Exception:  # LOM raises RuntimeError and others for unavailable properties
        return default


def _call(target, method, default=None):
    try:
        return getattr(target, method)()
    except Exception:
        return default


def _text(value):
    return value[:MAX_NAME] if isinstance(value, str) else ""


def _display(parameter):
    """The value as Live shows it ("-6.0 dB", "C", "440 Hz")."""
    if parameter is None:
        return None
    try:
        return _text(str(parameter))
    except Exception:
        return None


def _color(value):
    return "#%06x" % value if isinstance(value, int) and 0 <= value <= 0xFFFFFF else None


def _index(params, key, default=0):
    value = params.get(key, default)
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        raise BridgeError("INVALID", "%s must be a non-negative integer" % key)
    return value


class Reader(object):
    def __init__(self, song, application, script_version):
        self._song = song
        self._application = application
        self._script_version = script_version
        self._session_id = uuid.uuid4().hex
        self._methods = {
            "hello": lambda _params: self.hello(),
            "overview": lambda _params: self.overview(),
            "tracks": self.tracks,
            "track": self.track,
            "parameters": self.parameters,
            "notes": self.notes,
            "browse": self.browse,
            "search": self.search,
            "probe": lambda _params: self.probe_report(include_browser=True),
        }
        self._methods.update(LiveState(song, application, self._track_id).methods())

    def handle(self, method, params):
        action = self._methods.get(method) if isinstance(method, str) else None
        if action is None or not isinstance(params, dict):
            raise BridgeError("UNSUPPORTED", "Unknown method")
        return action(params)

    def hello(self):
        application = self._application()
        parts = [
            _call(application, name)
            for name in ("get_major_version", "get_minor_version", "get_bugfix_version")
        ]
        return {
            "protocol": PROTOCOL_VERSION,
            "scriptVersion": self._script_version,
            "sessionId": self._session_id,
            "liveVersion": None if None in parts else ".".join(str(part) for part in parts),
            "variant": _text(_call(application, "get_variant")) or None,
            # 0.4: what this script can read; the entry point adds the changes it can make.
            "reads": sorted(self._methods),
        }

    def overview(self):
        song = self._song()
        scenes = list(_get(song, "scenes", []))
        return {
            "tempo": _get(song, "tempo"),
            "numerator": _get(song, "signature_numerator"),
            "denominator": _get(song, "signature_denominator"),
            "isPlaying": _get(song, "is_playing"),
            "isRecording": bool(_get(song, "record_mode", False) or _get(song, "session_record", False)),
            "songTime": _get(song, "current_song_time"),
            "loop": {
                "enabled": bool(_get(song, "loop", False)),
                "start": _get(song, "loop_start", 0) or 0,
                "length": _get(song, "loop_length", 0) or 0,
            },
            "selectedTrackId": self._selected_track_id(),
            # Changes when another set is opened, so approvals for the previous one stop applying.
            "setId": "%x" % _get(song, "_live_ptr", 0),
            "trackCount": len(_get(song, "tracks", [])),
            "sceneCount": len(scenes),
            "returnTrackCount": len(_get(song, "return_tracks", [])),
            "sceneNames": [_text(_get(scene, "name")) for scene in scenes[:MAX_ITEMS]],
            "returnTracks": [
                {"id": track_id, "name": _text(_get(track, "name"))}
                for track_id, track in self._extra_tracks()
            ],
        }

    def tracks(self, params):
        offset = _index(params, "offset")
        limit = min(_index(params, "limit", MAX_PAGE), MAX_PAGE)
        tracks = list(self._song().tracks)
        page = tracks[offset : offset + limit]
        return {
            "total": len(tracks),
            "tracks": [self._summary(track, offset + i) for i, track in enumerate(page)],
        }

    def track(self, params):
        track, index, kind = self._find_track(params)
        clips = []
        # Group tracks have slots too, but their clips belong to the child tracks.
        for slot_index, slot in enumerate(_get(track, "clip_slots", [])):
            if len(clips) >= MAX_ITEMS:
                break
            if _get(slot, "has_clip"):
                clip = _get(slot, "clip")
                clips.append(
                    {
                        "slotIndex": slot_index,
                        "name": _text(_get(clip, "name")),
                        "lengthBeats": _get(clip, "length"),
                        "isMidi": bool(_get(clip, "is_midi_clip", False)),
                        "isPlaying": bool(_get(clip, "is_playing", False)),
                    }
                )
        result = self._summary(track, index, kind)
        result["id"] = params.get("trackId")
        result["clips"] = clips
        result["mixer"] = self._mixer(track)
        result["devices"] = [
            self._device(device, i)
            for i, device in enumerate(list(_get(track, "devices", []))[:MAX_ITEMS])
        ]
        return result

    def parameters(self, params):
        track = self._find_track(params)[0]
        devices = list(_get(track, "devices", []))
        device_index = _index(params, "deviceIndex")
        if device_index >= len(devices):
            raise BridgeError("NOT_FOUND", "Device not found")
        parameters = list(_get(devices[device_index], "parameters", []))
        offset = _index(params, "offset")
        limit = min(_index(params, "limit", MAX_PAGE), MAX_PAGE)
        return {
            "total": len(parameters),
            "parameters": [
                {
                    "index": offset + i,
                    "name": _text(_get(parameter, "name")),
                    "value": _get(parameter, "value"),
                    "min": _get(parameter, "min"),
                    "max": _get(parameter, "max"),
                    "display": _display(parameter),
                    "isQuantized": bool(_get(parameter, "is_quantized", False)),
                    "items": [_text(item) for item in list(_get(parameter, "value_items", []) or [])[:MAX_ITEMS]],
                }
                for i, parameter in enumerate(parameters[offset : offset + limit])
            ],
        }

    def notes(self, params):
        track = self._find_track(params)[0]
        slots = list(_get(track, "clip_slots", []))
        slot_index = _index(params, "slotIndex")
        if slot_index >= len(slots) or not _get(slots[slot_index], "has_clip"):
            raise BridgeError("NOT_FOUND", "There is no clip in that slot")
        clip = _get(slots[slot_index], "clip")
        if not _get(clip, "is_midi_clip"):
            raise BridgeError("UNSUPPORTED", "That clip is not a MIDI clip")
        offset = _index(params, "offset")
        limit = min(_index(params, "limit", MAX_PAGE), MAX_NOTES)
        # All pitches over the clip's loop or length. This call only reads.
        span = max(_get(clip, "length", 0) or 0, _get(clip, "loop_end", 0) or 0)
        notes = sorted(
            clip.get_notes_extended(0, 128, 0.0, span),
            key=lambda note: (note.start_time, note.pitch),
        )
        return {
            "total": len(notes),
            "notes": [
                {
                    "pitch": _get(note, "pitch"),
                    "start": _get(note, "start_time"),
                    "duration": _get(note, "duration"),
                    "velocity": _get(note, "velocity"),
                    "muted": bool(_get(note, "mute", False)),
                }
                for note in notes[offset : offset + limit]
            ],
        }

    def browse(self, params):
        """Lists one browser folder. Items are never loaded or previewed."""
        category = params.get("category")
        path = params.get("path", [])
        if category not in BROWSER_CATEGORIES or not isinstance(path, list) or len(path) > MAX_PATH:
            raise BridgeError("INVALID", "Unknown category or path too deep")
        node = _get(_get(self._application(), "browser"), category)
        if node is None:
            raise BridgeError("UNSUPPORTED", "This Live build does not expose that category")
        for position in path:
            children = _get(node, "children")
            index = _index({"path": position}, "path")
            if children is None or index >= len(children):
                raise BridgeError("NOT_FOUND", "Browser folder not found")
            node = children[index]
        children = _get(node, "children")
        if children is None:
            # Some roots (user folders) are plain lists of items.
            children = node if isinstance(node, (list, tuple)) else []
        offset = _index(params, "offset")
        limit = min(_index(params, "limit", MAX_PAGE), MAX_PAGE)
        total = len(children)
        return {
            "total": total,
            "items": [
                {
                    "index": index,
                    "name": _text(_get(children[index], "name")),
                    "isFolder": bool(_get(children[index], "is_folder", False)),
                    "isLoadable": bool(_get(children[index], "is_loadable", False)),
                    "isDevice": bool(_get(children[index], "is_device", False)),
                }
                for index in range(offset, min(offset + limit, total))
            ],
        }

    def search(self, params):
        """Finds browser items by name, depth-first, visiting a bounded number of items."""
        category, query = params.get("category"), params.get("query")
        if category not in BROWSER_CATEGORIES or not isinstance(query, str) or not 2 <= len(query) <= 40:
            raise BridgeError("INVALID", "Unknown category or query length")
        limit = min(_index(params, "limit", 15), MAX_MATCHES)
        root = _get(_get(self._application(), "browser"), category)
        if root is None:
            raise BridgeError("UNSUPPORTED", "This Live build does not expose that category")
        wanted = query.lower()
        matches, visited = [], 0
        stack = [(child, [index]) for index, child in reversed(list(enumerate(_get(root, "children", []) or [])))]
        while stack and len(matches) < limit and visited < MAX_VISITED:
            node, path = stack.pop()
            visited += 1
            name = _text(_get(node, "name"))
            if wanted in name.lower():
                matches.append({
                    "path": path,
                    "name": name,
                    "isLoadable": bool(_get(node, "is_loadable", False)),
                    "isDevice": bool(_get(node, "is_device", False)),
                })
            if _get(node, "is_folder", False) and len(path) < MAX_SEARCH_DEPTH:
                children = list(_get(node, "children", []) or [])
                stack.extend((child, path + [index]) for index, child in reversed(list(enumerate(children))))
        return {"matches": matches, "truncated": bool(stack) and len(matches) < limit}

    def probe_report(self, include_browser=False):
        report = {
            "python": "%d.%d.%d" % sys.version_info[:3],
            "platform": platform.machine(),
            "hasUnixSockets": hasattr(socket, "AF_UNIX"),
            "live": self.hello(),
        }
        if include_browser:
            browser = _get(self._application(), "browser")
            report["browserCategories"] = [
                name for name in BROWSER_CATEGORIES if _get(browser, name) is not None
            ]
        return report

    def _extra_tracks(self):
        """Return tracks and the master track, which live outside song.tracks."""
        song = self._song()
        extras = [
            (self._track_id(track, "return-%d" % i), track)
            for i, track in enumerate(list(_get(song, "return_tracks", []))[:MAX_ITEMS])
        ]
        master = _get(song, "master_track")
        if master is not None:
            extras.append((self._track_id(master, "master"), master))
        return extras

    def _find_track(self, params):
        wanted = params.get("trackId")
        for index, track in enumerate(self._song().tracks):
            if self._track_id(track, "index-%d" % index) == wanted:
                return track, index, None
        for index, (track_id, track) in enumerate(self._extra_tracks()):
            if track_id == wanted:
                # The master is always appended last, after the return tracks.
                returns = len(list(_get(self._song(), "return_tracks", [])))
                is_master = index >= returns
                return track, index, "master" if is_master else "return"
        raise BridgeError("NOT_FOUND", "Track not found")

    @property
    def session_id(self):
        return self._session_id

    def track_id(self, track, fallback):
        return self._track_id(track, fallback)

    def _track_id(self, track, fallback):
        pointer = _get(track, "_live_ptr")
        return "live-%x" % pointer if isinstance(pointer, int) else fallback

    def _selected_track_id(self):
        selected = _get(_get(_get(self._song(), "view"), "selected_track"), "_live_ptr")
        for index, track in enumerate(_get(self._song(), "tracks", [])):
            if selected is not None and _get(track, "_live_ptr") == selected:
                return self._track_id(track, "index-%d" % index)
        return None

    def _mixer(self, track):
        mixer = _get(track, "mixer_device")
        if mixer is None:
            return None
        returns = list(_get(self._song(), "return_tracks", []))
        return {
            "volume": _display(_get(mixer, "volume")),
            "pan": _display(_get(mixer, "panning")),
            "sends": [
                {
                    "index": i,
                    "name": _text(_get(returns[i], "name")) if i < len(returns) else "",
                    "display": _display(send),
                }
                for i, send in enumerate(list(_get(mixer, "sends", []))[:MAX_ITEMS])
            ],
        }

    def _summary(self, track, index, kind=None):
        if kind is None:
            if _get(track, "is_foldable"):
                kind = "group"
            elif _get(track, "has_midi_input"):
                kind = "midi"
            else:
                kind = "audio"
        return {
            "id": self._track_id(track, "%s-%d" % (kind if kind == "return" else "index", index)),
            "index": index,
            "name": _text(_get(track, "name")),
            "type": kind,
            "instruments": [
                _text(_get(device, "name"))
                for device in list(_get(track, "devices", []))[:MAX_ITEMS]
                if _get(device, "type") == 1
            ],
            "color": _color(_get(track, "color")),
            "mute": _get(track, "mute"),
            "solo": _get(track, "solo"),
            "arm": _get(track, "arm") if _get(track, "can_be_armed", False) else None,
        }

    def _device(self, device, index):
        result = {
            "index": index,
            "name": _text(_get(device, "name")),
            "className": _text(_get(device, "class_name")),
            "type": DEVICE_TYPES.get(_get(device, "type"), "unknown"),
            "chains": [],
        }
        # One level of rack contents: many Live presets are racks.
        if _get(device, "can_have_chains"):
            result["chains"] = [
                {
                    "name": _text(_get(chain, "name")),
                    "devices": [
                        _text(_get(inner, "name"))
                        for inner in list(_get(chain, "devices", []))[:MAX_ITEMS]
                    ],
                }
                for chain in list(_get(device, "chains", []))[:MAX_ITEMS]
            ]
        return result
