import clsx from "clsx";
import { useId, useState, type MouseEvent } from "react";

import { Panel } from "../../components/ui";
import { EDGE_NODE_ID, EDGE_PREVIEW_URL, withoutZones } from "../../lib/camera";
import { useFeed, type FeedState } from "../../lib/feed";
import {
  imageSize,
  pointerRatio,
  previewPointToLngLat,
  useNodeViews,
  viewMatches,
} from "../../lib/views";
import { useLive } from "../../state/live";
import { CameraZones } from "../map/CameraZones";
import type { Draft, Origin } from "../map/editor";
import { PhoneCameras } from "./PhoneCameras";

const FEED_TONE: Record<FeedState, string> = {
  connecting: "var(--color-elevated)",
  live: "var(--color-phosphor)",
  offline: "var(--color-critical)",
};

/**
 * Click a point in the camera image to find it on the map: the edge node publishes the
 * homography it calibrated, so the console can map that pixel onto the ground (ADR-0013).
 * Pixels above the horizon have no ground position, and say so.
 */
function useLocateInImage(siteId: string | undefined, nodeId: string) {
  const views = useNodeViews(siteId ?? "");
  const pin = useLive((s) => s.pin);
  const [message, setMessage] = useState<string | null>(null);
  const view = views.data?.find((v) => v.node_id === nodeId);

  return {
    view,
    message,
    onClick: (event: MouseEvent<HTMLImageElement>) => {
      if (!view) return;
      // object-contain letterboxes the frame; measure against the drawn image, not the box
      const box = event.currentTarget.getBoundingClientRect();
      const [x, y] = pointerRatio(box, imageSize(view), event.clientX, event.clientY);
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      const hit = previewPointToLngLat(view, x, y);
      if (!hit) {
        pin(null);
        setMessage("That is above the horizon — no point on the ground.");
        return;
      }
      pin({ lngLat: hit.lngLat, label: `${hit.east.toFixed(1)} m E, ${hit.north.toFixed(1)} m N` });
      setMessage(
        `${hit.lngLat[1].toFixed(6)}, ${hit.lngLat[0].toFixed(6)} · ` +
          `${hit.east.toFixed(1)} m E, ${hit.north.toFixed(1)} m N from the site origin`,
      );
    },
  };
}

/** The edge node's annotated preview, embedded as an MJPEG <img> (ADR-0011). */
export function CameraPanel({
  url = EDGE_PREVIEW_URL,
  siteId,
  nodeId = EDGE_NODE_ID,
  live,
}: {
  url?: string;
  siteId?: string;
  nodeId?: string;
  /** The zones in force. Drawn over the picture, so an edit shows without an edge restart. */
  live?: { zones: Draft[]; origin: Origin };
}) {
  const [shown, setShown] = useState(true);
  const bodyId = useId();
  const locate = useLocateInImage(siteId, nodeId);
  const overlay = locate.view && live && viewMatches(locate.view, live.origin) ? locate.view : null;
  const feed = useFeed(overlay ? withoutZones(url) : url, shown);

  return (
    <Panel
      title="Live camera"
      right={
        <div className="flex items-center gap-3">
          {shown && (
            <span
              role="status"
              className="flex items-center gap-1.5 text-xs capitalize"
              style={{ color: FEED_TONE[feed.state] }}
            >
              <span className="size-2 rounded-full" style={{ background: FEED_TONE[feed.state] }} />
              {feed.state}
            </span>
          )}
          <button
            type="button"
            className="btn-ghost"
            aria-expanded={shown}
            aria-controls={bodyId}
            onClick={() => {
              // Collapsing unmounts the <img>, closing the stream so the edge stops
              // encoding frames nobody watches; expanding opens a fresh one.
              if (!shown) feed.reconnect();
              setShown(!shown);
            }}
          >
            {shown ? "Collapse" : "Expand"}
          </button>
        </div>
      }
      className={clsx("shrink-0", shown ? "w-[360px] 2xl:w-[512px]" : "w-60")}
    >
      <div id={bodyId} className="flex min-h-0 flex-1 flex-col">
        {shown ? (
          <div className="relative aspect-video bg-ink-950">
            {feed.state !== "offline" && (
              <img
                key={feed.attempt}
                src={feed.src}
                alt="Annotated live view from the edge camera"
                className={clsx(
                  "absolute inset-0 size-full object-contain",
                  feed.state === "connecting" && "invisible",
                  locate.view && "cursor-crosshair",
                )}
                onLoad={feed.onLoad}
                onError={feed.onError}
                onClick={locate.onClick}
              />
            )}
            {overlay && live && feed.state === "live" && (
              <CameraZones view={overlay} zones={live.zones} className="pointer-events-none" />
            )}
            {feed.state === "connecting" && (
              <p className="hud-title absolute inset-0 grid animate-pulse place-items-center">
                Connecting to edge…
              </p>
            )}
            {feed.state === "offline" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-4 text-center">
                <span className="font-display text-sm font-bold text-critical">Camera offline</span>
                <span className="text-xs text-fg-muted">
                  {feed.fault === "no-frames"
                    ? "The edge node is sending no frames."
                    : "The edge node's preview is unreachable."}
                </span>
                <span className="max-w-full truncate font-mono text-xs text-fg-dim" title={url}>
                  {url}
                </span>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-xs text-fg-muted">
                    Retrying every 3 s · attempt {feed.attempt + 1}
                  </span>
                  <button type="button" className="btn-ghost" onClick={feed.reconnect}>
                    Retry now
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="flex flex-1 items-center justify-center px-3 py-4 text-center text-xs text-fg-dim">
            Feed hidden. The stream is closed until you expand it.
          </p>
        )}
      </div>
      {locate.view && (
        <p className="border-t border-line px-3 py-1.5 text-xs text-fg-dim">
          {locate.message ?? "Click the image to put that spot on the map."}
        </p>
      )}
      {siteId !== undefined && <PhoneCameras siteId={siteId} />}
    </Panel>
  );
}
