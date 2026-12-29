"""Local transport: newline-delimited JSON over a user-only Unix socket.

Knows nothing about music or AI: it authenticates, bounds and dispatches requests.
"""

from __future__ import absolute_import

import hmac
import json
import os
import socket
import stat
import time

PROTOCOL_VERSION = 1
# An import carries a whole part (up to 8192 notes); the socket is the user's own (0600).
MAX_REQUEST_BYTES = 1024 * 1024
RECEIVE_CHUNK = 64 * 1024
MAX_RESPONSE_BYTES = 512 * 1024
MAX_CLIENTS = 4
MAX_REQUESTS_PER_TICK = 8
IDLE_SECONDS = 60
REMEMBERED_IDS = 256


class BridgeError(Exception):
    def __init__(self, code, message):
        Exception.__init__(self, message)
        self.code = code


def state_dir():
    override = os.environ.get("STUDIOMATE_HOME")
    if override:
        return override
    return os.path.expanduser("~/Library/Application Support/StudioMate")


def write_status(directory, report, error):
    """Leaves a local diagnostic file, useful when the socket cannot be opened."""
    try:
        _private_dir(directory)
        path = os.path.join(directory, "probe-status.json")
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(descriptor, "w") as handle:
            json.dump({"error": error, "report": report}, handle, indent=2)
    except (IOError, OSError, ValueError):
        pass  # diagnostics only; the Live log already has the message


def _private_dir(path):
    if not os.path.isdir(path):
        os.makedirs(path, 0o700)
    os.chmod(path, 0o700)


def _read_token(directory):
    with open(os.path.join(directory, "token")) as handle:
        token = handle.read().strip()
    if len(token) < 32:
        raise BridgeError("CONFIG", "Token is missing or too short")
    return token


class _Client(object):
    _next_id = 0

    def __init__(self, connection):
        _Client._next_id += 1
        self.id = _Client._next_id  # lets a pairing stay bound to the connection that started it
        self.connection = connection
        self.inbound = b""
        self.outbound = b""
        self.seen_ids = []
        self.last_activity = time.time()


class Bridge(object):
    def __init__(self, directory, handler):
        self._handler = handler
        self._token = _read_token(directory)
        run_dir = os.path.join(directory, "run")
        _private_dir(directory)
        _private_dir(run_dir)
        self.path = os.path.join(run_dir, "bridge.sock")
        self._remove_stale_socket()
        self._server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self._server.bind(self.path)
        os.chmod(self.path, 0o600)
        self._server.listen(MAX_CLIENTS)
        self._server.setblocking(False)
        self._clients = []

    def _remove_stale_socket(self):
        if not os.path.exists(self.path):
            return
        if not stat.S_ISSOCK(os.stat(self.path).st_mode):
            raise BridgeError("CONFIG", "Socket path is occupied by another file")
        probe = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        probe.settimeout(0.05)
        try:
            probe.connect(self.path)
        except (IOError, OSError):
            os.unlink(self.path)
        else:
            raise BridgeError("CONFIG", "Another StudioMate bridge is already running")
        finally:
            probe.close()

    def tick(self):
        """Does a bounded amount of work and returns; never blocks."""
        self._accept()
        budget = MAX_REQUESTS_PER_TICK
        for client in list(self._clients):
            try:
                self._receive(client)
                budget = self._process(client, budget)
                self._send(client)
                if time.time() - client.last_activity > IDLE_SECONDS:
                    self._drop(client)
            except (IOError, OSError, BridgeError):
                self._drop(client)

    def close(self):
        for client in list(self._clients):
            self._drop(client)
        self._server.close()
        if os.path.exists(self.path):
            os.unlink(self.path)

    def _accept(self):
        try:
            connection, _ = self._server.accept()
        except (IOError, OSError):
            return  # nothing pending
        if len(self._clients) >= MAX_CLIENTS:
            connection.close()
            return
        connection.setblocking(False)
        self._clients.append(_Client(connection))

    def _receive(self, client):
        # Read what is waiting now, in chunks, up to one request's worth per tick.
        received = 0
        while received <= MAX_REQUEST_BYTES:
            try:
                data = client.connection.recv(RECEIVE_CHUNK)
            except BlockingIOError:
                break
            if not data:
                if received == 0:
                    raise BridgeError("CLOSED", "Client closed the connection")
                break
            client.inbound += data
            received += len(data)
            client.last_activity = time.time()
            if b"\n" in data:
                break

    def _process(self, client, budget):
        while budget > 0 and b"\n" in client.inbound:
            line, client.inbound = client.inbound.split(b"\n", 1)
            if len(line) > MAX_REQUEST_BYTES:
                raise BridgeError("TOO_LARGE", "Request too large")
            client.outbound += self._respond(client, line)
            budget -= 1
        if b"\n" not in client.inbound and len(client.inbound) > MAX_REQUEST_BYTES:
            raise BridgeError("TOO_LARGE", "Request too large")
        return budget

    def _respond(self, client, line):
        request_id = None
        started = time.time()
        try:
            request = json.loads(line.decode("utf-8"))
            if not isinstance(request, dict):
                raise BridgeError("INVALID", "Request must be an object")
            token = request.get("token")
            if not isinstance(token, str) or not hmac.compare_digest(
                token.encode("utf-8"), self._token.encode("utf-8")
            ):
                raise BridgeError("UNAUTHORIZED", "Authentication failed")
            request_id = self._check_envelope(client, request)
            result = self._handler(request.get("method"), request.get("params") or {}, client.id)
            response = {"v": PROTOCOL_VERSION, "id": request_id, "ok": True, "result": result}
        except BridgeError as error:
            response = _failure(request_id, error.code, str(error))
        except ValueError:
            response = _failure(request_id, "INVALID", "Malformed request")
        except Exception:  # never leak internals to the client
            response = _failure(request_id, "INTERNAL", "Read failed inside Live")

        # Time this request kept Live's main thread busy.
        response["elapsedMs"] = round((time.time() - started) * 1000, 3)
        encoded = json.dumps(response).encode("utf-8") + b"\n"
        if len(encoded) > MAX_RESPONSE_BYTES:
            encoded = json.dumps(_failure(request_id, "TOO_LARGE", "Response too large"))
            encoded = encoded.encode("utf-8") + b"\n"
        return encoded

    def _check_envelope(self, client, request):
        if request.get("v") != PROTOCOL_VERSION:
            raise BridgeError("VERSION", "Unsupported protocol version %d expected" % PROTOCOL_VERSION)
        request_id = request.get("id")
        if not isinstance(request_id, str) or not 0 < len(request_id) <= 64:
            raise BridgeError("INVALID", "Missing request id")
        if request_id in client.seen_ids:
            raise BridgeError("REPLAY", "Repeated request id")
        client.seen_ids = client.seen_ids[-REMEMBERED_IDS:] + [request_id]
        return request_id

    def _send(self, client):
        if not client.outbound:
            return
        try:
            sent = client.connection.send(client.outbound)
        except BlockingIOError:
            return
        client.outbound = client.outbound[sent:]
        if len(client.outbound) > MAX_RESPONSE_BYTES * 2:
            raise BridgeError("SLOW_CLIENT", "Client is not reading")

    def _drop(self, client):
        if client in self._clients:
            self._clients.remove(client)
        client.connection.close()


def _failure(request_id, code, message):
    return {
        "v": PROTOCOL_VERSION,
        "id": request_id,
        "ok": False,
        "error": {"code": code, "message": message},
    }
