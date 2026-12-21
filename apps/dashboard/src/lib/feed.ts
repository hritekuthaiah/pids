/** The edge preview's connection state, shared by every place that shows the stream. */
import { useEffect, useState } from "react";

import { attemptUrl, snapshotUrl } from "./camera";

const RETRY_MS = 3000;
/** A stream that connects but delivers no first frame within this is treated as down. */
const FIRST_FRAME_MS = 8000;
const PROBE_MS = 5000;

export type FeedState = "connecting" | "live" | "offline";
type Fault = "unreachable" | "no-frames";

/**
 * While live, load the edge's snapshot endpoint every PROBE_MS. Browsers fire no event
 * when an MJPEG stream dies mid-way (the <img> freezes on its last frame), so a probe
 * that errors, or is still unanswered at the next tick, is how a dead edge shows up.
 * An <img> load needs no CORS and never exposes the pixels to the page.
 */
function watchLiveness(url: string, onDead: () => void): (() => void) | undefined {
  const snapshot = snapshotUrl(url);
  if (!snapshot) return undefined;
  let pending: HTMLImageElement | null = null;
  const abandon = () => {
    if (!pending) return;
    pending.onload = null;
    pending.onerror = null;
    pending.removeAttribute("src");
    pending = null;
  };
  const id = setInterval(() => {
    if (pending) {
      abandon();
      onDead();
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      pending = null;
    };
    probe.onerror = () => {
      pending = null;
      onDead();
    };
    probe.src = `${snapshot}?t=${Date.now()}`;
    pending = probe;
  }, PROBE_MS);
  return () => {
    clearInterval(id);
    abandon();
  };
}

/** Connection state of the preview <img>: the first frame makes it live; an error, no
 *  first frame or a failed liveness probe makes it offline, and while the panel is shown
 *  a fresh attempt follows every RETRY_MS. */
export function useFeed(url: string, shown: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<FeedState>("connecting");
  const [fault, setFault] = useState<Fault>("unreachable");

  useEffect(() => {
    if (!shown) return;
    if (state === "live") {
      return watchLiveness(url, () => {
        setFault("unreachable");
        setState("offline");
      });
    }
    const id =
      state === "offline"
        ? setTimeout(() => {
            setAttempt((n) => n + 1);
            setState("connecting");
          }, RETRY_MS)
        : setTimeout(() => {
            setFault("no-frames");
            setState("offline");
          }, FIRST_FRAME_MS);
    return () => {
      clearTimeout(id);
    };
  }, [shown, state, url, attempt]);

  return {
    state,
    fault,
    attempt,
    src: attemptUrl(url, attempt),
    onLoad: () => {
      setState("live");
    },
    onError: () => {
      setFault("unreachable");
      setState("offline");
    },
    reconnect: () => {
      setAttempt((n) => n + 1);
      setState("connecting");
    },
  };
}
