"""Changes for playing live (0.4): session settings, locators, scenes, stopping clips,
monitoring and Capture MIDI. Mixed into Changes; same rules: one named function per change,
checks in the same main-thread call, nothing deletes or overwrites material.
"""

from __future__ import absolute_import

from .checks import _name, _number, _require
from .live_state import LAUNCH_QUANTIZATION, MONITORING, RECORD_QUANTIZATION

# Live accepts these time-signature denominators.
DENOMINATORS = (1, 2, 4, 8, 16)
MAX_LOCATORS = 128
LOCATOR_TOLERANCE = 0.001
# Song.capture_midi destination: 0 auto, 1 Session, 2 Arrangement.
CAPTURE_TO_SESSION = 1


class LiveChanges(object):
    """Expects self._song, self._track and self._scene from Changes."""

    def live_actions(self):
        return {
            "set_time_signature": self.set_time_signature,
            "set_quantization": self.set_quantization,
            "set_metronome": self.set_metronome,
            "add_locator": self.add_locator,
            "rename_scene": self.rename_scene,
            "stop_track_clips": self.stop_track_clips,
            "stop_all": self.stop_all,
            "set_track_monitoring": self.set_track_monitoring,
            "capture_midi": self.capture_midi,
        }

    def set_time_signature(self, song, args):
        numerator = int(_number(args.get("numerator"), 1, 99, "Numerator"))
        denominator = args.get("denominator")
        _require(denominator in DENOMINATORS, "INVALID", "Unsupported denominator")
        expected = args.get("expected")
        _require(isinstance(expected, dict) and expected.get("numerator") == song.signature_numerator
                 and expected.get("denominator") == song.signature_denominator,
                 "CONFLICT", "The time signature changed in Live")
        song.signature_numerator = numerator
        song.signature_denominator = denominator
        return {"numerator": song.signature_numerator, "denominator": song.signature_denominator}

    def set_quantization(self, song, args):
        target, value = args.get("target"), args.get("value")
        if target == "launch":
            _require(value in LAUNCH_QUANTIZATION, "INVALID", "Unknown launch quantization")
            song.clip_trigger_quantization = LAUNCH_QUANTIZATION.index(value)
        elif target == "record":
            _require(value in RECORD_QUANTIZATION, "INVALID", "Unknown record quantization")
            song.midi_recording_quantization = RECORD_QUANTIZATION.index(value)
        else:
            _require(False, "INVALID", "Unknown quantization")
        return {"target": target, "value": value}

    def set_metronome(self, song, args):
        enabled = args.get("enabled")
        _require(isinstance(enabled, bool), "INVALID", "enabled must be true or false")
        song.metronome = enabled
        return {"enabled": enabled}

    def add_locator(self, song, args):
        """Live has one call that adds or deletes the locator at the song position: it only runs
        here when no locator is there, so it can only add."""
        time_beats = _number(args.get("timeBeats"), 0, 100000, "Locator position")
        name = _name(args.get("name"))
        cues = list(song.cue_points)
        _require(len(cues) == args.get("expectedCount"), "CONFLICT", "The locators changed in Live")
        _require(len(cues) < MAX_LOCATORS, "LIMIT", "Too many locators")
        _require(all(abs(cue.time - time_beats) > LOCATOR_TOLERANCE for cue in cues), "CONFLICT",
                 "There is already a locator there")
        position = song.current_song_time
        song.current_song_time = time_beats
        song.set_or_delete_cue()
        song.current_song_time = position
        added = [cue for cue in song.cue_points if abs(cue.time - time_beats) <= LOCATOR_TOLERANCE]
        _require(len(added) == 1, "UNSUPPORTED", "Live did not add the locator")
        target_cue = added[0]
        if name is not None:
            target_cue.name = name
        return {"timeBeats": target_cue.time, "name": target_cue.name}

    def rename_scene(self, song, args):
        target_scene = self._scene(args.get("sceneIndex"))
        name = _name(args.get("name"))
        _require(name is not None, "INVALID", "name required")
        _require(target_scene.name == args.get("expectedName"), "CONFLICT", "The scene changed in Live")
        target_scene.name = name
        return {"name": name}

    def stop_track_clips(self, song, args):
        self._track(args).stop_all_clips()
        return {"stopped": True}

    def stop_all(self, song, args):
        """Emergency stop: every clip now (not quantized) and the transport."""
        song.stop_all_clips(False)
        song.stop_playing()
        return {"stopped": True}

    def set_track_monitoring(self, song, args):
        target_track = self._track(args)
        value = args.get("monitoring")
        _require(value in MONITORING, "INVALID", "Unknown monitoring state")
        _require(getattr(target_track, "can_be_armed", False), "CONFLICT", "This track has no monitoring")
        target_track.current_monitoring_state = MONITORING.index(value)
        return {"monitoring": value}

    def capture_midi(self, song, args):
        """Capture MIDI only into new Session clips: refused while an armed track plays a clip,
        where Live would add the notes to that clip. Never into the Arrangement, where the new clip
        could cover material."""
        _require(getattr(song, "can_capture_midi", False), "CONFLICT", "Live has nothing to capture")
        armed = [candidate for candidate in song.tracks if getattr(candidate, "arm", False)]
        _require(len(armed) > 0, "CONFLICT", "Arm a MIDI track first")
        _require(all(getattr(candidate, "playing_slot_index", -1) < 0 for candidate in armed), "CONFLICT",
                 "An armed track is playing a clip: stop it first")
        song.capture_midi(CAPTURE_TO_SESSION)
        return {"captured": True}
