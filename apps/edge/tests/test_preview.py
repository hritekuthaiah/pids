"""The preview server over real HTTP: which picture each URL gets, and when it is encoded."""

from __future__ import annotations

import threading
from collections.abc import Iterator
from http.client import HTTPConnection, HTTPResponse

import cv2
import numpy as np
import pytest

from pids_edge.preview import PreviewServer

WITH_ZONES = np.full((48, 64, 3), 255, np.uint8)
WITHOUT_ZONES = np.zeros((48, 64, 3), np.uint8)


@pytest.fixture
def preview() -> Iterator[PreviewServer]:
    server = PreviewServer("127.0.0.1", 0)
    server.start()
    yield server
    server.stop()


@pytest.fixture
def camera(preview: PreviewServer) -> Iterator[None]:
    """Submits frames as the pipeline does: the plain picture only while it is asked for."""
    stop = threading.Event()

    def loop() -> None:
        while not stop.wait(0.005):
            preview.submit(WITH_ZONES)
            if preview.watched(zones=False):
                preview.submit(WITHOUT_ZONES, zones=False)

    preview.submit(WITH_ZONES)
    thread = threading.Thread(target=loop)
    thread.start()
    yield
    stop.set()
    thread.join()


def _get(conn: HTTPConnection, path: str) -> HTTPResponse:
    conn.request("GET", path)
    return conn.getresponse()


def _connect(preview: PreviewServer) -> HTTPConnection:
    return HTTPConnection("127.0.0.1", preview._httpd.server_port, timeout=5)


def _has_zones(jpeg: bytes) -> bool:
    image = cv2.imdecode(np.frombuffer(jpeg, np.uint8), cv2.IMREAD_COLOR)
    assert image is not None
    return bool(image.mean() > 128)


def _next_part(resp: HTTPResponse) -> bytes:
    assert resp.readline() == b"--pidsframe\r\n"
    assert resp.readline() == b"Content-Type: image/jpeg\r\n"
    size = int(resp.readline().split(b":")[1])
    resp.readline()
    jpeg = resp.read(size)
    resp.readline()
    return jpeg


@pytest.mark.parametrize(
    ("query", "zones"),
    [
        ("", True),
        ("?t=123", True),
        ("?attempt=2&zones=on", True),
        ("?zones=off", False),
        ("?zones=off&t=123", False),
        ("?attempt=2&zones=off&t=123", False),
    ],
)
@pytest.mark.usefixtures("camera")
def test_zones_off_picks_the_picture_without_outlines(
    preview: PreviewServer, query: str, zones: bool
) -> None:
    conn = _connect(preview)
    resp = _get(conn, f"/snapshot.jpg{query}")
    assert resp.status == 200
    assert _has_zones(resp.read()) is zones
    conn.close()

    conn = _connect(preview)
    with _get(conn, f"/stream.mjpg{query}") as resp:
        assert [_has_zones(_next_part(resp)) for _ in range(3)] == [zones] * 3
        assert preview.watched(zones=zones)
        assert not preview.watched(zones=not zones)
    conn.close()


def test_plain_snapshot_waits_for_a_new_frame_and_leaves_nothing_behind(
    preview: PreviewServer,
) -> None:
    got: list[bytes | None] = []
    asker = threading.Thread(target=lambda: got.append(preview.snapshot(zones=False)))
    preview.submit(WITHOUT_ZONES, zones=False)  # nobody asked: not kept
    asker.start()
    while not preview.watched(zones=False):
        pass
    assert not got
    preview.submit(WITHOUT_ZONES, zones=False)
    asker.join(timeout=5)
    assert got[0] is not None
    assert not preview.watched(zones=False)
    assert preview.wait_frame(-1, timeout=0, zones=False)[1] is None


def test_snapshot_before_the_first_frame_is_unavailable(preview: PreviewServer) -> None:
    conn = _connect(preview)
    resp = _get(conn, "/snapshot.jpg")
    assert resp.status == 503
    resp.read()
    conn.close()
