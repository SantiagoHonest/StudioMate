"""StudioMateProbe: read-only bridge between Ableton Live and StudioMate.

No threads are used: Live calls update_display() on its main thread about every
100 ms, and both socket I/O (non-blocking) and Live Object Model reads happen there.
"""

from __future__ import absolute_import

from _Framework.ControlSurface import ControlSurface

from .bridge import Bridge, state_dir, write_status
from .reader import Reader

SCRIPT_VERSION = "0.1.0"


class StudioMateProbe(ControlSurface):
    def __init__(self, c_instance):
        ControlSurface.__init__(self, c_instance)
        self._bridge = None
        directory = state_dir()
        reader = Reader(self.song, self.application, SCRIPT_VERSION)
        try:
            self._bridge = Bridge(directory, reader.handle)
            write_status(directory, reader.probe_report(), None)
            self.log_message("StudioMateProbe %s listening (read-only)" % SCRIPT_VERSION)
        except Exception as error:  # Live must keep working even if the bridge cannot start
            write_status(directory, reader.probe_report(), "%s: %s" % (type(error).__name__, error))
            self.log_message("StudioMateProbe could not start: %s" % error)

    def update_display(self):
        ControlSurface.update_display(self)
        if self._bridge is not None:
            try:
                self._bridge.tick()
            except Exception as error:
                self.log_message("StudioMateProbe bridge error: %s" % error)

    def disconnect(self):
        if self._bridge is not None:
            self._bridge.close()
            self._bridge = None
        ControlSurface.disconnect(self)


def create_instance(c_instance):
    return StudioMateProbe(c_instance)
