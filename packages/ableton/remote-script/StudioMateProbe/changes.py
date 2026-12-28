"""Every change StudioMate can make to the Live Set: one named function each, no generic setter.

Only writer.py calls these, after checking the pairing signature. Each runs on Live's main
thread, inside one undo step opened by writer.py, and checks its own preconditions in the same
call that applies it. Nothing here deletes, overwrites notes or replaces devices.
"""

from __future__ import absolute_import

import re

from .bridge import BridgeError

try:
    import Live  # only exists inside Ableton Live

    NoteSpecification = Live.Clip.MidiNoteSpecification
except Exception:  # older Live builds and tests fall back to set_notes
    NoteSpecification = None

TEMPO_RANGE = (20.0, 999.0)
MAX_CLIP_BEATS = 1024.0
MAX_NOTES = 256
MAX_NAME = 64
MAX_PATH = 8
# Tracks and scenes Live allows per edition; unknown editions are not limited here.
TRACK_LIMITS = {"Lite": 8, "Intro": 16}
SCENE_LIMITS = {"Lite": 16, "Intro": 16}
DB_RANGE = (-70.0, 6.0)
# Native Live content only: external plugins are never loaded.
LOADABLE_CATEGORIES = ("instruments", "sounds", "drums", "audio_effects", "midi_effects")
# Changes that restructure the set or load devices wait until Live is stopped.
NEEDS_STOPPED = ("set_tempo", "create_track", "create_scene", "duplicate_scene", "load_device")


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


class Changes(object):
    def __init__(self, song, application, track_id, variant):
        self._song = song
        self._application = application
        self._track_id = track_id
        self._variant = variant
        self.actions = {
            "set_tempo": self.set_tempo,
            "create_track": self.create_track,
            "create_midi_clip": self.create_midi_clip,
            "transport": self.transport,
            "fire_clip": self.fire_clip,
            "fire_scene": self.fire_scene,
            "set_song_loop": self.set_song_loop,
            "rename_track": self.rename_track,
            "set_track_color": self.set_track_color,
            "set_track_switch": self.set_track_switch,
            "set_track_level": self.set_track_level,
            "set_track_pan": self.set_track_pan,
            "select_track": self.select_track,
            "create_scene": self.create_scene,
            "duplicate_scene": self.duplicate_scene,
            "duplicate_clip": self.duplicate_clip,
            "add_notes": self.add_notes,
            "write_clip_copy": self.write_clip_copy,
            "set_clip_loop": self.set_clip_loop,
            "load_device": self.load_device,
            "set_device_parameter": self.set_device_parameter,
        }

    # --- Lookups ---

    def _track(self, args, key="trackId"):
        wanted = args.get(key)
        for index, candidate in enumerate(self._song().tracks):
            if self._track_id(candidate, "index-%d" % index) == wanted:
                return candidate
        raise BridgeError("NOT_FOUND", "Track not found")

    def _slot(self, target_track, slot_index):
        slots = list(target_track.clip_slots)
        _require(_index(slot_index, "slotIndex") < len(slots), "NOT_FOUND", "Clip slot not found")
        return slots[slot_index]

    def _clip(self, target_track, slot_index):
        slot = self._slot(target_track, slot_index)
        _require(slot.has_clip, "NOT_FOUND", "There is no clip in that slot")
        return slot.clip

    def _empty_slot(self, target_track, slot_index):
        slot = self._slot(target_track, slot_index)
        _require(not slot.has_clip, "CONFLICT", "That clip slot is not empty")
        return slot

    def _scene(self, scene_index):
        scenes = list(self._song().scenes)
        _require(_index(scene_index, "sceneIndex") < len(scenes), "NOT_FOUND", "Scene not found")
        return scenes[scene_index]

    @staticmethod
    def _is_midi(target_track):
        return bool(getattr(target_track, "has_midi_input", False)) and not getattr(target_track, "is_foldable", False)

    @staticmethod
    def _note_count(clip):
        span = max(getattr(clip, "length", 0) or 0, getattr(clip, "loop_end", 0) or 0)
        return len(clip.get_notes_extended(0, 128, 0.0, span))

    # --- Transport ---

    def set_tempo(self, song, args):
        tempo = _number(args.get("tempo"), TEMPO_RANGE[0], TEMPO_RANGE[1], "Tempo")
        expected = _number(args.get("expectedTempo"), TEMPO_RANGE[0], TEMPO_RANGE[1], "Tempo")
        _require(abs(song.tempo - expected) < 0.001, "CONFLICT", "The tempo changed in Live")
        song.tempo = tempo
        return {"tempo": song.tempo}

    def transport(self, song, args):
        action = args.get("action")
        _require(action in ("play", "stop"), "INVALID", "Unknown transport action")
        if action == "play":
            song.start_playing()
        else:
            song.stop_playing()
        return {"action": action}

    def fire_clip(self, song, args):
        self._clip(self._track(args), args.get("slotIndex"))
        self._slot(self._track(args), args.get("slotIndex")).fire()
        return {"fired": True}

    def fire_scene(self, song, args):
        self._scene(args.get("sceneIndex")).fire()
        return {"fired": True}

    def set_song_loop(self, song, args):
        enabled = args.get("enabled")
        _require(isinstance(enabled, bool), "INVALID", "enabled must be true or false")
        start = _number(args.get("startBeats"), 0, 100000, "Loop start")
        length = _number(args.get("lengthBeats"), 0.25, 100000, "Loop length")
        song.loop_start = start
        song.loop_length = length
        song.loop = enabled
        return {"enabled": enabled, "start": start, "length": length}

    # --- Tracks and scenes ---

    def create_track(self, song, args):
        track_type = args.get("trackType")
        _require(track_type in ("midi", "audio"), "INVALID", "trackType must be midi or audio")
        name = _name(args.get("name"))
        current = [self._track_id(candidate, "index-%d" % i) for i, candidate in enumerate(song.tracks)]
        _require(args.get("expectedTrackIds") == current, "CONFLICT", "The tracks changed in Live")
        limit = TRACK_LIMITS.get(self._variant())
        _require(limit is None or len(current) < limit, "LIMIT", "This Live edition allows %s tracks" % limit)

        index = len(current)
        if track_type == "midi":
            song.create_midi_track(index)
        else:
            song.create_audio_track(index)
        created_track = song.tracks[index]
        if name is not None:
            created_track.name = name
        return {"trackId": self._track_id(created_track, "index-%d" % index), "index": index}

    def rename_track(self, song, args):
        target_track = self._track(args)
        name = _name(args.get("name"))
        _require(name is not None, "INVALID", "name required")
        target_track.name = name
        return {"name": name}

    def set_track_color(self, song, args):
        target_track = self._track(args)
        color = args.get("color")
        _require(isinstance(color, str) and re.match(r"^#[0-9a-f]{6}$", color) is not None, "INVALID", "Invalid color")
        target_track.color = int(color[1:], 16)  # Live picks the nearest color of its palette
        return {"color": color}

    def set_track_switch(self, song, args):
        target_track = self._track(args)
        prop, value = args.get("property"), args.get("value")
        _require(isinstance(value, bool), "INVALID", "value must be true or false")
        if prop == "mute":
            target_track.mute = value
        elif prop == "solo":
            target_track.solo = value
        elif prop == "arm":
            _require(getattr(target_track, "can_be_armed", False), "CONFLICT", "This track cannot be armed")
            target_track.arm = value
        else:
            raise BridgeError("INVALID", "Unknown property")
        return {prop: value}

    def set_track_level(self, song, args):
        target_track = self._track(args)
        db = _number(args.get("db"), DB_RANGE[0], DB_RANGE[1], "Level")
        mixer = target_track.mixer_device
        if args.get("property") == "volume":
            target_parameter = mixer.volume
        elif args.get("property") == "send":
            sends = list(mixer.sends)
            send_index = _index(args.get("sendIndex"), "sendIndex")
            _require(send_index < len(sends), "NOT_FOUND", "That send does not exist")
            target_parameter = sends[send_index]
        else:
            raise BridgeError("INVALID", "Unknown property")
        target_parameter.value = self._value_for_db(target_parameter, db)
        return {"display": str(target_parameter)}

    def _value_for_db(self, parameter, db):
        """Live's fader curve is not public: search the value whose display matches the dB."""
        _require(hasattr(parameter, "str_for_value"), "UNSUPPORTED", "This Live build cannot convert dB")
        low, high = parameter.min, parameter.max
        if db <= DB_RANGE[0]:
            return low
        for _ in range(40):
            middle = (low + high) / 2.0
            shown = _db_of(parameter.str_for_value(middle))
            _require(shown is not None, "UNSUPPORTED", "Unexpected level display")
            if shown < db:
                low = middle
            else:
                high = middle
        return high

    def set_track_pan(self, song, args):
        target_track = self._track(args)
        target_parameter = target_track.mixer_device.panning
        target_parameter.value = _number(args.get("pan"), -1.0, 1.0, "Pan")
        return {"display": str(target_parameter)}

    def select_track(self, song, args):
        song.view.selected_track = self._track(args)
        return {"selected": True}

    def create_scene(self, song, args):
        name = _name(args.get("name"))
        count = len(list(song.scenes))
        _require(args.get("expectedSceneCount") == count, "CONFLICT", "The scenes changed in Live")
        limit = SCENE_LIMITS.get(self._variant())
        _require(limit is None or count < limit, "LIMIT", "This Live edition allows %s scenes" % limit)
        song.create_scene(count)
        created_scene = list(song.scenes)[count]
        if name is not None:
            created_scene.name = name
        return {"sceneIndex": count}

    def duplicate_scene(self, song, args):
        count = len(list(song.scenes))
        _require(args.get("expectedSceneCount") == count, "CONFLICT", "The scenes changed in Live")
        limit = SCENE_LIMITS.get(self._variant())
        _require(limit is None or count < limit, "LIMIT", "This Live edition allows %s scenes" % limit)
        scene_index = args.get("sceneIndex")
        self._scene(scene_index)
        song.duplicate_scene(scene_index)
        return {"sceneIndex": scene_index + 1}

    # --- Clips and notes ---

    def create_midi_clip(self, song, args):
        target_track = self._track(args)
        beats = _number(args.get("lengthBeats"), 0.25, MAX_CLIP_BEATS, "Length")
        name = _name(args.get("name"))
        _require(self._is_midi(target_track), "CONFLICT", "MIDI clips can only be created on MIDI tracks")
        slot = self._empty_slot(target_track, args.get("slotIndex"))
        slot.create_clip(beats)
        created_clip = slot.clip
        if name is not None:
            created_clip.name = name
        return {"trackId": args.get("trackId"), "slotIndex": args.get("slotIndex"), "lengthBeats": created_clip.length}

    def duplicate_clip(self, song, args):
        source_track = self._track(args)
        target_track = self._track(args, "targetTrackId")
        _require(self._is_midi(source_track) == self._is_midi(target_track), "CONFLICT",
                 "The copy needs a track of the same type")
        self._clip(source_track, args.get("slotIndex"))
        target_slot = self._empty_slot(target_track, args.get("targetSlotIndex"))
        self._slot(source_track, args.get("slotIndex")).duplicate_clip_to(target_slot)
        return {"slotIndex": args.get("targetSlotIndex")}

    def add_notes(self, song, args):
        target_track = self._track(args)
        clip = self._clip(target_track, args.get("slotIndex"))
        _require(getattr(clip, "is_midi_clip", False), "CONFLICT", "That clip is not a MIDI clip")
        _require(self._note_count(clip) == 0, "CONFLICT", "That clip already has notes")
        self._write_notes(clip, args.get("notes"))
        return {"noteCount": len(args.get("notes"))}

    def write_clip_copy(self, song, args):
        """A transformed copy: a new clip in an empty slot. The source is only read."""
        source_track = self._track(args)
        target_track = self._track(args, "targetTrackId")
        _require(self._is_midi(source_track) and self._is_midi(target_track), "CONFLICT", "Copies need MIDI tracks")
        source = self._clip(source_track, args.get("slotIndex"))
        _require(self._note_count(source) == args.get("sourceNoteCount"), "CONFLICT", "The original clip changed")
        name = _name(args.get("name"))
        target_slot = self._empty_slot(target_track, args.get("targetSlotIndex"))
        target_slot.create_clip(source.length)
        created_clip = target_slot.clip
        if name is not None:
            created_clip.name = name
        self._write_notes(created_clip, args.get("notes"))
        return {"slotIndex": args.get("targetSlotIndex"), "noteCount": len(args.get("notes"))}

    def _write_notes(self, clip, notes):
        _require(isinstance(notes, list) and 0 < len(notes) <= MAX_NOTES, "INVALID", "1-%d notes" % MAX_NOTES)
        checked = []
        for note in notes:
            _require(isinstance(note, dict), "INVALID", "Invalid note")
            pitch = note.get("pitch")
            _require(isinstance(pitch, int) and 0 <= pitch <= 127, "INVALID", "Pitch must be 0-127")
            start = _number(note.get("start"), 0, clip.length - 0.0001, "Note start")
            duration = _number(note.get("duration"), 0.0001, MAX_CLIP_BEATS, "Note duration")
            velocity = _number(note.get("velocity"), 1, 127, "Velocity")
            checked.append((pitch, start, duration, velocity, bool(note.get("muted", False))))
        if NoteSpecification is not None:
            clip.add_new_notes(tuple(
                NoteSpecification(pitch=p, start_time=s, duration=d, velocity=v, mute=m)
                for p, s, d, v, m in checked
            ))
        else:
            clip.set_notes(tuple(checked))

    def set_clip_loop(self, song, args):
        clip = self._clip(self._track(args), args.get("slotIndex"))
        start = _number(args.get("startBeats"), 0, MAX_CLIP_BEATS, "Loop start")
        end = _number(args.get("endBeats"), 0.0001, MAX_CLIP_BEATS, "Loop end")
        _require(end > start, "INVALID", "The loop end must be after its start")
        target_clip = clip
        # Live rejects a start beyond the current end, so move the end first when growing.
        if start >= target_clip.loop_end:
            target_clip.loop_end = end
            target_clip.loop_start = start
        else:
            target_clip.loop_start = start
            target_clip.loop_end = end
        return {"loopStart": target_clip.loop_start, "loopEnd": target_clip.loop_end}

    # --- Devices ---

    def load_device(self, song, args):
        target_track = self._track(args)
        role, category, path = args.get("role"), args.get("category"), args.get("path")
        _require(role in ("instrument", "effect"), "INVALID", "Unknown role")
        _require(category in LOADABLE_CATEGORIES, "INVALID", "Unknown category")
        _require(isinstance(path, list) and 0 < len(path) <= MAX_PATH, "INVALID", "Invalid path")
        browser = self._application().browser
        # In hot-swap mode Live would replace the device being swapped instead of adding one.
        _require(getattr(browser, "hotswap_target", None) is None, "CONFLICT",
                 "Hot-swap mode is active in Live: close it first")
        item = getattr(browser, category)
        for position in path:
            children = list(item.children)
            _require(_index(position, "path") < len(children), "NOT_FOUND", "Library item not found")
            item = children[position]
        _require(item.name == args.get("itemName") and item.is_loadable, "CONFLICT", "The library item changed")
        devices_before = len(list(target_track.devices))
        if role == "instrument":
            _require(self._is_midi(target_track), "CONFLICT", "Instruments go on MIDI tracks")
            _require(not any(getattr(d, "type", 0) == 1 for d in target_track.devices), "CONFLICT",
                     "The track already has an instrument")
        song.view.selected_track = target_track
        browser.load_item(item)
        return {"devicesBefore": devices_before}

    def set_device_parameter(self, song, args):
        target_track = self._track(args)
        devices = list(target_track.devices)
        device_index = _index(args.get("deviceIndex"), "deviceIndex")
        _require(device_index < len(devices), "NOT_FOUND", "Device not found")
        parameters = list(devices[device_index].parameters)
        parameter_index = _index(args.get("parameterIndex"), "parameterIndex")
        _require(parameter_index < len(parameters), "NOT_FOUND", "Parameter not found")
        target_parameter = parameters[parameter_index]
        _require(target_parameter.name == args.get("parameterName"), "CONFLICT", "The parameter changed")
        _require(getattr(target_parameter, "is_enabled", True), "CONFLICT", "That parameter is not editable now")
        value = _number(args.get("value"), target_parameter.min, target_parameter.max, "Value")
        if getattr(target_parameter, "is_quantized", False):
            value = round(value)
        target_parameter.value = value
        return {"display": str(target_parameter)}
