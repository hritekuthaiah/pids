import clsx from "clsx";
import type { ReactNode, Ref, SVGProps } from "react";

import { imageSize, ringToPixels, type NodeView } from "../../lib/views";
import { ZONE_HEX, type Draft } from "./editor";

/**
 * Zones as the camera sees them, laid over its picture. The viewBox is the frame itself,
 * and `meet` letterboxes it exactly as `object-contain` does the <img> underneath.
 */
export function CameraZones({
  view,
  zones,
  selected = null,
  onZone,
  className,
  children,
  ...svg
}: {
  view: NodeView;
  zones: Draft[];
  selected?: string | null;
  onZone?: (id: string) => void;
  children?: ReactNode;
  ref?: Ref<SVGSVGElement>;
} & Omit<SVGProps<SVGSVGElement>, "ref">) {
  const [width, height] = imageSize(view);
  return (
    <svg
      viewBox={`0 0 ${String(width)} ${String(height)}`}
      preserveAspectRatio="xMidYMid meet"
      className={clsx("absolute inset-0 size-full", className)}
      {...svg}
    >
      {zones.map((z) => (
        <polygon
          key={z.id}
          data-zone={z.id}
          points={ringToPixels(view, z.ring)
            .map((p) => p.join(","))
            .join(" ")}
          fill={ZONE_HEX[z.kind]}
          fillOpacity={0.12}
          stroke={ZONE_HEX[z.kind]}
          strokeWidth={z.id === selected ? 3 : 2}
          vectorEffect="non-scaling-stroke"
          onClick={() => {
            onZone?.(z.id);
          }}
        />
      ))}
      {children}
    </svg>
  );
}
