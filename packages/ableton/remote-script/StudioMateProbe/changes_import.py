"""Importing into the Arrangement (0.5): a MIDI part with its notes, or an audio file from a
StudioMate import folder. Mixed into Changes. A clip is only created where its track has no
clip yet, and an audio file is only read from ~/Music/StudioMate/Imports/<import>/<file>:
the path is built here from two checked names, never received.
"""

from __future__ import absolute_import

import os
import re

from .checks import _name, _number, _require

try:
    import Live  # noqa: F401  (only inside Live)

    NoteSpecification = Live.Clip.MidiNoteSpecification
except Exception:  # tests fall back to set_notes
    NoteSpecification = None

MAX_IMPORT_NOTES = 8192
MAX_IMPORT_BEATS = 16384.0
IMPORT_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,79}$")
IMPORT_FILE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.()-]{0,119}\.(wav|aif|aiff|flac)$")
TOLERANCE = 0.0001


def imports_root():
    return os.path.join(os.path.expanduser("~"), "Music", "StudioMate", "Imports")


def import_file_path(import_id, file_name):
    """The only way to name an audio file: an import folder and a plain file name in it."""
    _require(isinstance(import_id, str) and IMPORT_ID.match(import_id), "INVALID", "Invalid import")
    _require(isinstance(file_name, str) and IMPORT_FILE.match(file_name) and ".." not in file_name,
             "INVALID", "Invalid file name")
    root = os.path.realpath(imports_root())
    path = os.path.realpath(os.path.join(root, import_id, file_name))
    _require(path.startswith(root + os.sep), "INVALID", "The file is outside StudioMate's imports")
    _require(os.path.isfile(path) and os.path.getsize(path) > 0, "NOT_FOUND", "The file is not in the import folder")
    return path


class ImportChanges(object):
    """Expects self._track from Changes."""

    def import_actions(self):
        return {
            "import_midi_clip": self.import_midi_clip,
            "import_audio_clip": self.import_audio_clip,
        }

    def import_midi_clip(self, song, args):
        target_track = self._track(args)
        _require(getattr(target_track, "has_midi_input", False), "CONFLICT", "MIDI parts go on a MIDI track")
        start = _number(args.get("startBeats"), 0, MAX_IMPORT_BEATS, "Start")
        length = _number(args.get("lengthBeats"), 0.25, MAX_IMPORT_BEATS, "Length")
        notes = self._checked_notes(args.get("notes"), length)
        self._require_free(target_track, start, start + length)
        _require(hasattr(target_track, "create_midi_clip"), "UNSUPPORTED",
                 "This Live version cannot create Arrangement clips from a script (Live 12.1.10 or later)")
        created_clip = target_track.create_midi_clip(start, length)
        name = _name(args.get("name"))
        if name is not None:
            created_clip.name = name
        if notes:
            if NoteSpecification is not None:
                created_clip.add_new_notes(tuple(
                    NoteSpecification(pitch=p, start_time=s, duration=d, velocity=v, mute=False)
                    for p, s, d, v in notes
                ))
            else:
                created_clip.set_notes(tuple((p, s, d, v, False) for p, s, d, v in notes))
        return {"startBeats": start, "noteCount": len(notes)}

    def import_audio_clip(self, song, args):
        target_track = self._track(args)
        _require(not getattr(target_track, "has_midi_input", False), "CONFLICT", "Audio files go on an audio track")
        start = _number(args.get("startBeats"), 0, MAX_IMPORT_BEATS, "Start")
        length = _number(args.get("lengthBeats"), TOLERANCE, MAX_IMPORT_BEATS, "Length")
        path = import_file_path(args.get("importId"), args.get("file"))
        self._require_free(target_track, start, start + length)
        _require(hasattr(target_track, "create_audio_clip"), "UNSUPPORTED",
                 "This Live version cannot place audio in the Arrangement from a script")
        created_clip = target_track.create_audio_clip(path, start)
        # Unwarped: the file keeps its own timing, aligned with the other layers from bar 1.
        if getattr(created_clip, "warping", None) is not None:
            created_clip.warping = False
        name = _name(args.get("name"))
        if name is not None:
            created_clip.name = name
        return {"startBeats": start, "warping": bool(getattr(created_clip, "warping", False))}

    @staticmethod
    def _require_free(track, start, end):
        for clip in getattr(track, "arrangement_clips", ()):
            _require(not (clip.start_time < end - TOLERANCE and clip.end_time > start + TOLERANCE),
                     "CONFLICT", "That track already has a clip there in the Arrangement")

    @staticmethod
    def _checked_notes(notes, length):
        _require(isinstance(notes, list) and len(notes) <= MAX_IMPORT_NOTES, "INVALID",
                 "Up to %d notes" % MAX_IMPORT_NOTES)
        checked = []
        for note in notes:
            _require(isinstance(note, dict), "INVALID", "Invalid note")
            pitch = note.get("pitch")
            _require(isinstance(pitch, int) and 0 <= pitch <= 127, "INVALID", "Pitch must be 0-127")
            start = _number(note.get("start"), 0, length - TOLERANCE, "Note start")
            duration = _number(note.get("duration"), TOLERANCE, MAX_IMPORT_BEATS, "Note duration")
            velocity = _number(note.get("velocity"), 1, 127, "Velocity")
            checked.append((pitch, start, duration, velocity))
        return checked
