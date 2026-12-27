"""StudioMateProbe: read-only bridge between Ableton Live and StudioMate.

No threads are used: Live calls update_display() on its main thread about every
100 ms, and both socket I/O (non-blocking) and Live Object Model reads happen there.
"""

from __future__ import absolute_import

from _Framework.ControlSurface import ControlSurface

from .bridge import Bridge, state_dir, write_status
from .reader import Reader

SCRIPT_VERSION = "0.1.0"


# update_display runs about every 100 ms: retry a failed start every 2 seconds.
RETRY_TICKS = 20


class StudioMateProbe(ControlSurface):
    def __init__(self, c_instance):
        ControlSurface.__init__(self, c_instance)
        self._bridge = None
        self._directory = state_dir()
        self._reader = Reader(self.song, self.application, SCRIPT_VERSION)
        self._ticks = 0
        self._last_error = None
        self._start_bridge()

    def _start_bridge(self):
        # When the user moves the script to another row, Live creates the new instance
        # before closing the old one, so the first attempt can find the socket taken.
        try:
            self._bridge = Bridge(self._directory, self._reader.handle)
        except Exception as error:  # Live must keep working even if the bridge cannot start
            message = "%s: %s" % (type(error).__name__, error)
            if message != self._last_error:  # log each problem once, not every retry
                self._last_error = message
                write_status(self._directory, self._reader.probe_report(), message)
                self.log_message("StudioMateProbe could not start, will retry: %s" % error)
            return
        self._last_error = None
        write_status(self._directory, self._reader.probe_report(), None)
        self.log_message("StudioMateProbe %s listening (read-only)" % SCRIPT_VERSION)

    def update_display(self):
        ControlSurface.update_display(self)
        if self._bridge is None:
            self._ticks += 1
            if self._ticks % RETRY_TICKS == 0:
                self._start_bridge()
            return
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
