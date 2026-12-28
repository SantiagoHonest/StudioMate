"""StudioMateProbe: bridge between Ableton Live and StudioMate.

No threads are used: Live calls update_display() on its main thread about every
100 ms, and both socket I/O (non-blocking) and Live Object Model access happen there.
Reading is always available. Changes exist only if writer.py is installed, and then only
for a paired StudioMate Desktop (see writer.py).
"""

from __future__ import absolute_import

from _Framework.ControlSurface import ControlSurface

from .bridge import Bridge, BridgeError, state_dir, write_status
from .reader import Reader

try:
    from .writer import Writer
except ImportError:  # read-only installation
    Writer = None

SCRIPT_VERSION = "0.4.0"

# update_display runs about every 100 ms: retry a failed start every 2 seconds.
RETRY_TICKS = 20
WRITE_METHODS = ("pair_begin", "pair_finish", "pair_status", "lock", "write", "was_applied")


class StudioMateProbe(ControlSurface):
    def __init__(self, c_instance):
        ControlSurface.__init__(self, c_instance)
        self._bridge = None
        self._directory = state_dir()
        self._reader = Reader(self.song, self.application, SCRIPT_VERSION)
        self._writer = None
        if Writer is not None:
            self._writer = Writer(
                self.song, self.application, self._reader.track_id,
                self._reader.session_id, self.show_message,
            )
        self._ticks = 0
        self._last_error = None
        self._start_bridge()

    def _start_bridge(self):
        # When the user moves the script to another row, Live creates the new instance
        # before closing the old one, so the first attempt can find the socket taken.
        try:
            self._bridge = Bridge(self._directory, self._handle)
        except Exception as error:  # Live must keep working even if the bridge cannot start
            message = "%s: %s" % (type(error).__name__, error)
            if message != self._last_error:  # log each problem once, not every retry
                self._last_error = message
                write_status(self._directory, self._reader.probe_report(), message)
                self.log_message("StudioMateProbe could not start, will retry: %s" % error)
            return
        self._last_error = None
        write_status(self._directory, self._reader.probe_report(), None)
        mode = "read-only" if self._writer is None else "read and paired writes"
        self.log_message("StudioMateProbe %s listening (%s)" % (SCRIPT_VERSION, mode))

    def _handle(self, method, params, connection_id):
        if method not in WRITE_METHODS:
            result = self._reader.handle(method, params)
            if method == "hello":
                result["writes"] = self._writer is not None
                # Not secret: lets the app see that Live forgot its key (lock, reload).
                result["keyId"] = None if self._writer is None else self._writer.key_id()
                result["changes"] = [] if self._writer is None else self._writer.change_names()
            return result
        if self._writer is None:
            raise BridgeError("UNSUPPORTED", "This installation is read-only")
        if not isinstance(params, dict):
            raise BridgeError("INVALID", "params must be an object")
        if method == "pair_begin":
            return self._writer.pair_begin(connection_id)
        if method == "pair_finish":
            return self._writer.pair_finish(connection_id, params)
        if method == "pair_status":
            return self._writer.status()
        if method == "lock":
            return self._writer.lock()
        if method == "was_applied":
            return self._writer.was_applied(params)
        result = self._writer.write(params)
        # The log never receives arguments, names or codes: only that a change happened.
        self.log_message("StudioMateProbe applied a change")
        return result

    def update_display(self):
        ControlSurface.update_display(self)
        if self._writer is not None:
            self._writer.tick()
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
        if self._writer is not None:
            # Not a lock: another set may take over the trust within seconds (see writer.py).
            self._writer.release()
        if self._bridge is not None:
            self._bridge.close()
            self._bridge = None
        ControlSurface.disconnect(self)


def create_instance(c_instance):
    return StudioMateProbe(c_instance)
