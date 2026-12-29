"""Read-only state for playing live (0.4): session settings, locators, Live's CPU meter, track
meters and routing. Nothing here assigns or calls a mutator; everything is read defensively,
so a property a Live build lacks comes back as None.
"""

from __future__ import absolute_import

from .bridge import BridgeError

MAX_TRACKS = 64
MAX_LOCATORS = 128
MAX_NAME = 128
# Live's clip launch quantization values, in the order of Song.clip_trigger_quantization.
LAUNCH_QUANTIZATION = ("none", "8 bars", "4 bars", "2 bars", "1 bar", "1/2", "1/2T", "1/4",
                       "1/4T", "1/8", "1/8T", "1/16", "1/16T", "1/32")
# Song.midi_recording_quantization: off, then grid values.
RECORD_QUANTIZATION = ("none", "1/4", "1/8", "1/8T", "1/8+1/8T", "1/16", "1/16T", "1/16+1/16T", "1/32")
MONITORING = ("in", "auto", "off")


def _get(target, attribute, default=None):
    try:
        return getattr(target, attribute)
    except Exception:  # LOM raises RuntimeError and others for unavailable properties
        return default


def _text(value):
    return value[:MAX_NAME] if isinstance(value, str) else ""


def _named(values, index):
    return values[index] if isinstance(index, int) and 0 <= index < len(values) else None


def _number(value):
    return float(value) if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def _flag(value):
    return value if isinstance(value, bool) else None


class LiveState(object):
    """The reads a performer needs, kept cheap: one pass over tracks, no browser access."""

    def __init__(self, song, application, track_id):
        self._song = song
        self._application = application
        self._track_id = track_id

    def methods(self):
        return {
            "session_settings": lambda _params: self.session_settings(),
            "locators": lambda _params: self.locators(),
            "performance": lambda _params: self.performance(),
            "meters": lambda _params: self.meters(),
            "routing": self.routing,
            "arrangement_clips": self.arrangement_clips,
        }

    def session_settings(self):
        song = self._song()
        return {
            "timeSignature": {
                "numerator": _get(song, "signature_numerator"),
                "denominator": _get(song, "signature_denominator"),
            },
            "launchQuantization": _named(LAUNCH_QUANTIZATION, _get(song, "clip_trigger_quantization")),
            "recordQuantization": _named(RECORD_QUANTIZATION, _get(song, "midi_recording_quantization")),
            "metronome": _flag(_get(song, "metronome")),
            "sessionRecord": _flag(_get(song, "session_record")),
            "arrangementRecord": _flag(_get(song, "record_mode")),
            "arrangementOverdub": _flag(_get(song, "arrangement_overdub")),
            "canCaptureMidi": _flag(_get(song, "can_capture_midi")),
            "isPlaying": _flag(_get(song, "is_playing")),
        }

    def locators(self):
        cues = list(_get(self._song(), "cue_points", []))[:MAX_LOCATORS]
        return {
            "locators": [
                {"index": index, "name": _text(_get(cue, "name")), "timeBeats": _number(_get(cue, "time"))}
                for index, cue in enumerate(cues)
            ]
        }

    def performance(self):
        """Live's own CPU meter (what its toolbar shows), when this build reports it."""
        application = self._application()
        return {
            "averageCpu": _number(_get(application, "average_process_usage")),
            "peakCpu": _number(_get(application, "peak_process_usage")),
        }

    def meters(self):
        song = self._song()
        tracks = []
        for index, track in enumerate(list(_get(song, "tracks", []))[:MAX_TRACKS]):
            tracks.append({
                "id": self._track_id(track, "index-%d" % index),
                "left": _number(_get(track, "output_meter_left")),
                "right": _number(_get(track, "output_meter_right")),
                "playingSlot": self._slot(_get(track, "playing_slot_index")),
                "firedSlot": self._slot(_get(track, "fired_slot_index")),
            })
        master = _get(song, "master_track")
        return {
            "tracks": tracks,
            "master": {"left": _number(_get(master, "output_meter_left")),
                       "right": _number(_get(master, "output_meter_right"))},
        }

    @staticmethod
    def _slot(value):
        # Live reports -1 for none and -2 for "stop button fired".
        return value if isinstance(value, int) and value >= 0 else None

    def routing(self, params):
        wanted = params.get("trackId")
        for index, track in enumerate(_get(self._song(), "tracks", [])):
            if self._track_id(track, "index-%d" % index) == wanted:
                return {
                    "input": _text(_get(_get(track, "input_routing_type"), "display_name")) or None,
                    "inputChannel": _text(_get(_get(track, "input_routing_channel"), "display_name")) or None,
                    "output": _text(_get(_get(track, "output_routing_type"), "display_name")) or None,
                    "monitoring": _named(MONITORING, _get(track, "current_monitoring_state")),
                    "canBeArmed": bool(_get(track, "can_be_armed", False)),
                    "arm": _flag(_get(track, "arm")),
                }
        raise BridgeError("NOT_FOUND", "Track not found")

    def arrangement_clips(self, params):
        """The track's Arrangement clips, in beats (notes counted for the first 64 MIDI clips)."""
        wanted = params.get("trackId")
        for index, track in enumerate(_get(self._song(), "tracks", [])):
            if self._track_id(track, "index-%d" % index) != wanted:
                continue
            out = []
            for position, clip in enumerate(list(_get(track, "arrangement_clips", []))[:512]):
                is_audio = bool(_get(clip, "is_audio_clip", False))
                count = None
                if not is_audio and position < 64:
                    span = max(_get(clip, "length", 0) or 0, _get(clip, "loop_end", 0) or 0)
                    count = len(clip.get_notes_extended(0, 128, 0.0, span))
                out.append({
                    "name": _text(_get(clip, "name")),
                    "startBeats": _get(clip, "start_time", 0),
                    "endBeats": _get(clip, "end_time", 0),
                    "isAudio": is_audio,
                    "noteCount": count,
                    "warping": _flag(_get(clip, "warping")) if is_audio else None,
                })
            return {"clips": out}
        raise BridgeError("NOT_FOUND", "Track not found")
