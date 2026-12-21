/**
 * What each camera can see, and how to turn a point in its image into a point on the
 * map (ADR-0013). The edge node publishes the homography it calibrated; the console
 * applies it, so a click on the live preview lands where that pixel is on the ground.
 */
import { useQuery } from "@tanstack/react-query";

import type { components } from "@pids/api-client";

import { metresPerDegree } from "../features/map/geo";
import { pids } from "./api";

/**
 * As the API client hands it over: JSON arrays, not tuples (openapi-fetch widens the
 * schema's fixed-length `image_size`), so read it through `imageSize` below.
 */
export type NodeView = Omit<components["schemas"]["NodeView"], "image_size"> & {
  image_size: number[];
};

/** The camera's frame size, defaulting to a harmless 1x1 if the wire disagrees. */
export function imageSize(view: NodeView): [number, number] {
  const [w = 1, h = 1] = view.image_size;
  return [w, h];
}

/** Image pixel -> site metres (east, north), or null at or above the horizon. */
export function pixelToGround(view: NodeView, x: number, y: number): [number, number] | null {
  const h = view.homography;
  const [r0, r1, r2] = h;
  if (!r0 || !r1 || !r2) return null;
  const w = (r2[0] ?? 0) * x + (r2[1] ?? 0) * y + (r2[2] ?? 0);
  // The sign of w at the image's bottom centre is the "in front of the camera" side.
  const [width, height] = imageSize(view);
  const centre = (r2[0] ?? 0) * (width / 2) + (r2[1] ?? 0) * (height - 1) + (r2[2] ?? 0);
  if (w === 0 || Math.sign(w) !== Math.sign(centre)) return null;
  return [
    ((r0[0] ?? 0) * x + (r0[1] ?? 0) * y + (r0[2] ?? 0)) / w,
    ((r1[0] ?? 0) * x + (r1[1] ?? 0) * y + (r1[2] ?? 0)) / w,
  ];
}

/** Site metres -> [lon, lat] on the local tangent plane, as the site itself defines it. */
export function groundToLngLat(view: NodeView, east: number, north: number): [number, number] {
  // the same ellipsoid the server uses: a spherical degree is 0.6% off, 6 cm across 10 m
  const per = metresPerDegree(view.origin.lat);
  return [view.origin.lon + east / per.lon, view.origin.lat + north / per.lat];
}

/** [lon, lat] -> site metres: the inverse of `groundToLngLat`. */
export function lngLatToGround(view: NodeView, [lon, lat]: [number, number]): [number, number] {
  const per = metresPerDegree(view.origin.lat);
  return [(lon - view.origin.lon) * per.lon, (lat - view.origin.lat) * per.lat];
}

type Vec3 = [number, number, number];

/**
 * Site metres -> homogeneous image coordinates, scaled so the third component is the
 * depth relative to the picture's bottom centre: positive in front of the camera.
 */
function groundToImage(view: NodeView): ((ground: [number, number]) => Vec3) | null {
  const [a = 0, b = 0, c = 0] = view.homography[0] ?? [];
  const [d = 0, e = 0, f = 0] = view.homography[1] ?? [];
  const [g = 0, h = 0, i = 0] = view.homography[2] ?? [];
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const [width, height] = imageSize(view);
  const k = (g * (width / 2) + h * (height - 1) + i) / det;
  if (!Number.isFinite(k) || k === 0) return null;
  return ([x, y]) => [
    k * ((e * i - f * h) * x + (c * h - b * i) * y + (b * f - c * e)),
    k * ((f * g - d * i) * x + (a * i - c * g) * y + (c * d - a * f)),
    k * ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d)),
  ];
}

/** Anything nearer the lens than this share of the bottom-centre depth is cut away. */
const MIN_DEPTH = 0.02;

/** A point on the map as an image pixel, or null when it is behind the camera. */
export function lngLatToPixel(view: NodeView, at: [number, number]): [number, number] | null {
  const p = groundToImage(view)?.(lngLatToGround(view, at));
  return p && p[2] > MIN_DEPTH ? [p[0] / p[2], p[1] / p[2]] : null;
}

/**
 * A ground polygon as the camera sees it. Straight edges stay straight under a homography,
 * so projecting the corners is exact once the part behind the camera is cut off.
 */
export function ringToPixels(view: NodeView, ring: [number, number][]): [number, number][] {
  const project = groundToImage(view);
  if (!project) return [];
  const points = ring.map((p) => project(lngLatToGround(view, p)));
  const out: [number, number][] = [];
  points.forEach((p, n) => {
    const q = points[(n + 1) % points.length] ?? p;
    if (p[2] > MIN_DEPTH) out.push([p[0] / p[2], p[1] / p[2]]);
    if (p[2] > MIN_DEPTH !== q[2] > MIN_DEPTH) {
      const t = (MIN_DEPTH - p[2]) / (q[2] - p[2]);
      out.push([(p[0] + t * (q[0] - p[0])) / MIN_DEPTH, (p[1] + t * (q[1] - p[1])) / MIN_DEPTH]);
    }
  });
  return out;
}

/** Why a spot in the picture cannot be a zone corner. */
export type NoGround = "horizon" | "range";

/** An image pixel as a zone corner: only floor the camera really covers will do. */
export function pixelToCorner(view: NodeView, x: number, y: number): [number, number] | NoGround {
  const [width, height] = imageSize(view);
  const ground = pixelToGround(view, x, y);
  const near = pixelToGround(view, width / 2, height - 1);
  if (!ground || !near) return "horizon";
  // The footprint is already clipped at the node's range, so its farthest corner is the limit.
  const reach = Math.max(
    ...view.footprint.map((p) => {
      const [east, north] = lngLatToGround(view, [p.lon, p.lat]);
      return Math.hypot(east - near[0], north - near[1]);
    }),
  );
  if (Math.hypot(ground[0] - near[0], ground[1] - near[1]) > reach * 1.02) return "range";
  return groundToLngLat(view, ground[0], ground[1]);
}

/**
 * Where a pointer is inside an `object-contain` picture, as a share of its width and
 * height: outside 0..1 means the letterbox around it.
 */
export function pointerRatio(
  box: { left: number; top: number; width: number; height: number },
  [imgW, imgH]: [number, number],
  clientX: number,
  clientY: number,
): [number, number] {
  const scale = Math.min(box.width / imgW, box.height / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return [
    (clientX - box.left - (box.width - w) / 2) / w,
    (clientY - box.top - (box.height - h) / 2) / h,
  ];
}

/**
 * Whether the view was published for the site as it stands. After a relocation the camera
 * node still reports the old origin until it restarts on the exported file, and zones
 * drawn through that view would land at the old place.
 */
export function viewMatches(view: NodeView, origin: { lat: number; lon: number }): boolean {
  const [east, north] = lngLatToGround(view, [origin.lon, origin.lat]);
  return Math.hypot(east, north) < 0.05;
}

/** A click on the preview, in displayed pixels, as a point on the map. */
export function previewPointToLngLat(
  view: NodeView,
  xRatio: number,
  yRatio: number,
): { lngLat: [number, number]; east: number; north: number } | null {
  const [width, height] = imageSize(view);
  const ground = pixelToGround(view, xRatio * width, yRatio * height);
  if (!ground) return null;
  const [east, north] = ground;
  return { lngLat: groundToLngLat(view, east, north), east, north };
}

/** Camera footprints as GeoJSON, for the map to draw what is really covered. */
export function footprintGeoJSON(views: NodeView[]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: views
      .filter((v) => v.footprint.length >= 3)
      .map((v) => ({
        type: "Feature",
        id: `view:${v.node_id}`,
        properties: { node_id: v.node_id, rms_m: v.calibration_rms_m },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              ...v.footprint.map((p): [number, number] => [p.lon, p.lat]),
              [v.footprint[0]?.lon ?? 0, v.footprint[0]?.lat ?? 0],
            ],
          ],
        },
      })),
  };
}

export function useNodeViews(siteId: string) {
  return useQuery({
    queryKey: ["node-views", siteId],
    refetchInterval: 20_000,
    queryFn: async (): Promise<NodeView[]> => {
      const { data } = await pids.api.GET("/api/v1/sites/{site_id}/views", {
        params: { path: { site_id: siteId } },
      });
      return data ?? [];
    },
  });
}
