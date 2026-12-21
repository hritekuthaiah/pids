import { useRef, useState, type PointerEvent, type MouseEvent } from "react";

import { EDGE_PREVIEW_URL, withoutZones } from "../../lib/camera";
import { useFeed } from "../../lib/feed";
import {
  imageSize,
  lngLatToPixel,
  pixelToCorner,
  pointerRatio,
  viewMatches,
  type NodeView,
  type NoGround,
} from "../../lib/views";
import { CameraZones } from "./CameraZones";
import { effectiveOrigin, MIN_VERTICES, ZONE_HEX, type EditorState, type LngLat } from "./editor";

const REFUSAL: Record<NoGround, string> = {
  horizon: "That spot is not on the floor. Click where a person's feet would be.",
  range: "That is too far away for this camera to measure. Click nearer.",
};

/**
 * Draw zones on the camera's own picture instead of the map: at room scale the satellite
 * image shows nothing to aim at, while the floor in the picture is what the zone is for.
 * Clicks go through the calibrated homography, so the zone is the same ground polygon
 * whichever surface drew it.
 */
export function CameraDrawing({
  view,
  state,
  url = EDGE_PREVIEW_URL,
  onVertex,
  onFinish,
  onSelect,
  onCorner,
  onRemoveCorner,
}: {
  view: NodeView;
  state: EditorState;
  url?: string;
  onVertex: (at: LngLat) => void;
  onFinish: () => void;
  onSelect: (id: string | null) => void;
  onCorner: (id: string, index: number, lat: number, lon: number) => void;
  onRemoveCorner: (id: string, index: number) => void;
}) {
  const feed = useFeed(withoutZones(url), true);
  const svg = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  // Capturing the pointer sends the click that ends a drag to the picture itself, where it
  // would read as "clicked empty floor" and drop the selection.
  const endsDrag = useRef(false);
  const [refusal, setRefusal] = useState<NoGround | null>(null);
  const [width, height] = imageSize(view);
  const origin = effectiveOrigin(state);

  if (origin && !viewMatches(view, origin)) {
    return (
      <Notice>
        The site has moved since this camera last reported, so its picture no longer lines up. Save,
        run <code className="font-mono">make site-export</code>, restart the camera node, then draw
        here.
      </Notice>
    );
  }

  /** The floor under the pointer; a drag that leaves the picture sticks to its edge. */
  const cornerAt = (e: MouseEvent, clamp: boolean): LngLat | null => {
    if (!svg.current) return null;
    let [x, y] = pointerRatio(
      svg.current.getBoundingClientRect(),
      [width, height],
      e.clientX,
      e.clientY,
    );
    if (clamp) {
      x = Math.min(1, Math.max(0, x));
      y = Math.min(1, Math.max(0, y));
    } else if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    const at = pixelToCorner(view, x * width, y * height);
    setRefusal(typeof at === "string" ? at : null);
    return typeof at === "string" ? null : at;
  };

  const selected = state.drafts.find((d) => d.id === state.selected);
  const ring = state.drawing ?? selected?.ring ?? [];
  const tone = ZONE_HEX[state.drawing ? state.drawKind : (selected?.kind ?? "warning")];
  const pixels = ring.map((p) => lngLatToPixel(view, p));

  return (
    <div className="absolute inset-0 bg-ink-950">
      {feed.state !== "offline" && (
        <img
          key={feed.attempt}
          src={feed.src}
          alt="Live camera picture to draw zones on"
          className="absolute inset-0 size-full object-contain"
          onLoad={feed.onLoad}
          onError={feed.onError}
        />
      )}
      <CameraZones
        ref={svg}
        role="application"
        aria-label="Draw zones on the camera picture"
        view={view}
        zones={state.drafts}
        selected={state.selected}
        className={state.drawing ? "cursor-crosshair" : undefined}
        onClick={(e: MouseEvent<SVGSVGElement>) => {
          if (endsDrag.current) {
            endsDrag.current = false;
            return;
          }
          if (state.drawing) {
            // the second click of the double-click that closes the outline is not a corner
            if (e.detail > 1) return;
            const at = cornerAt(e, false);
            if (at) onVertex(at);
          } else if (e.target === e.currentTarget) onSelect(null);
        }}
        onDoubleClick={() => {
          if (state.drawing) onFinish();
        }}
        onZone={(id) => {
          if (!state.drawing) onSelect(id);
        }}
        onPointerMove={(e: PointerEvent<SVGSVGElement>) => {
          if (dragging === null || !selected) return;
          const at = cornerAt(e, true);
          if (at) onCorner(selected.id, dragging, at[1], at[0]);
        }}
        onPointerUp={() => {
          setDragging(null);
        }}
        onPointerCancel={() => {
          endsDrag.current = false;
          setDragging(null);
        }}
      >
        {state.drawing && (
          <polyline
            points={pixels
              .filter((p) => p !== null)
              .map((p) => p.join(","))
              .join(" ")}
            fill="none"
            stroke={tone}
            strokeWidth={2}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {pixels.map(
          (p, i) =>
            p && (
              <circle
                key={i}
                data-corner={i}
                cx={p[0]}
                cy={p[1]}
                r={width / 110}
                fill={tone}
                stroke="#fff"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  endsDrag.current = false;
                  if (state.drawing && i === 0 && ring.length >= MIN_VERTICES) onFinish();
                  else if (!state.drawing && selected && e.altKey) onRemoveCorner(selected.id, i);
                }}
                onPointerDown={(e) => {
                  if (state.drawing || e.altKey) return;
                  svg.current?.setPointerCapture(e.pointerId);
                  endsDrag.current = true;
                  setDragging(i);
                }}
              />
            ),
        )}
      </CameraZones>
      {feed.state === "offline" && (
        <Notice>
          No picture from the camera node. Start it with{" "}
          <code className="font-mono">make edge</code>; this retries on its own.
        </Notice>
      )}
      {refusal && (
        <p
          role="alert"
          className="hud absolute bottom-14 left-1/2 -translate-x-1/2 bg-ink-900/95 px-3 py-2 text-xs text-fg"
        >
          {REFUSAL[refusal]}
        </p>
      )}
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink-950/80 p-6">
      <p className="max-w-sm text-center text-sm text-fg-muted">{children}</p>
    </div>
  );
}
