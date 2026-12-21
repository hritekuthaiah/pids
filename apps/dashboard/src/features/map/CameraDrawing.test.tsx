import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pixelToCorner, type NodeView } from "../../lib/views";
import { CameraDrawing } from "./CameraDrawing";
import { initial, reduce, type Action, type EditorState, type LngLat } from "./editor";

const ORIGIN = { lat: 13.262, lon: 77.42 };
const VIEW: NodeView = {
  schema_version: 1,
  site_id: "demo-room",
  node_id: "edge-01",
  at: "2026-12-21T17:00:00Z",
  image_size: [1280, 720],
  homography: [
    [0.022473367, -0.0, -14.382954926],
    [-0.0, -0.010550607, 21.934834705],
    [0.0, 0.007937122, 1.0],
  ],
  footprint: [
    { lat: 13.262, lon: 77.42 },
    { lat: 13.2621, lon: 77.42 },
    { lat: 13.2621, lon: 77.4201 },
  ],
  origin: ORIGIN,
  calibration_method: "click",
  calibration_rms_m: 0.02,
};

function corner(x: number, y: number): LngLat {
  const at = pixelToCorner(VIEW, x, y);
  if (typeof at === "string") throw new Error(at);
  return at;
}

const ZONE = {
  id: "secure-core",
  name: "Secure core",
  kind: "critical" as const,
  ring: [corner(400, 300), corner(800, 300), corner(800, 600), corner(400, 600)],
};

function show(state: EditorState) {
  const on = {
    onVertex: vi.fn(),
    onFinish: vi.fn(),
    onSelect: vi.fn(),
    onCorner: vi.fn(),
    onRemoveCorner: vi.fn(),
  };
  const { container } = render(<CameraDrawing view={VIEW} state={state} {...on} />);
  const handle = (i: number) => {
    const el = container.querySelector(`[data-corner="${String(i)}"]`);
    if (!el) throw new Error(`no handle ${String(i)}`);
    return el;
  };
  return { ...on, handle, container };
}

const from = (...actions: Action[]) => actions.reduce(reduce, initial([ZONE], ORIGIN));
const picture = () => screen.getByRole("application");

describe("CameraDrawing", () => {
  beforeEach(() => {
    // the drawing surface is exactly one frame in size, so client px are image px
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 1280, 720),
    );
    Object.assign(Element.prototype, { setPointerCapture: vi.fn() });
  });

  it("asks the camera for a picture without its own, possibly outdated, outlines", () => {
    show(from());
    expect(screen.getByRole("img").getAttribute("src")).toContain("zones=off");
  });

  it("turns clicks on the floor into zone corners", () => {
    const { onVertex } = show(from({ t: "draw", kind: "critical" }));
    fireEvent.click(picture(), { clientX: 640, clientY: 500 });
    expect(onVertex).toHaveBeenCalledWith(corner(640, 500));
  });

  it("closes on a double-click without adding the second click as a corner", () => {
    const { onVertex, onFinish } = show(from({ t: "draw", kind: "critical" }));
    fireEvent.click(picture(), { clientX: 640, clientY: 500, detail: 2 });
    fireEvent.doubleClick(picture());
    expect(onVertex).not.toHaveBeenCalled();
    expect(onFinish).toHaveBeenCalledOnce();
  });

  it("closes when the first corner is clicked again, once there are three", () => {
    const three = ZONE.ring.slice(0, 3).map((at) => ({ t: "vertex" as const, at }));
    const { handle, onFinish, onVertex } = show(from({ t: "draw", kind: "warning" }, ...three));
    fireEvent.click(handle(0));
    expect(onFinish).toHaveBeenCalledOnce();
    expect(onVertex).not.toHaveBeenCalled();
  });

  it("refuses a spot too far away to measure and says so", () => {
    const near = { ...VIEW, footprint: [{ lat: 13.26203, lon: 77.42 }] };
    const onVertex = vi.fn();
    render(
      <CameraDrawing
        view={near}
        state={from({ t: "draw", kind: "critical" })}
        onVertex={onVertex}
        onFinish={vi.fn()}
        onSelect={vi.fn()}
        onCorner={vi.fn()}
        onRemoveCorner={vi.fn()}
      />,
    );
    fireEvent.click(picture(), { clientX: 640, clientY: 10 });
    expect(onVertex).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("too far away");
  });

  it("selects a zone by clicking it", () => {
    const { container, onSelect } = show(from());
    fireEvent.click(container.querySelector('[data-zone="secure-core"]') as Element);
    expect(onSelect).toHaveBeenCalledWith("secure-core");
  });

  it("drags a corner of the selected zone, and stops when released", () => {
    const { handle, onCorner, onSelect } = show(from({ t: "select", id: "secure-core" }));
    fireEvent.pointerDown(handle(2), { pointerId: 1 });
    fireEvent.pointerMove(picture(), { clientX: 900, clientY: 650 });
    const [lon, lat] = corner(900, 650);
    expect(onCorner).toHaveBeenCalledWith("secure-core", 2, lat, lon);
    fireEvent.pointerUp(picture());
    fireEvent.click(picture()); // the captured pointer's click lands on the picture
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.pointerMove(picture(), { clientX: 700, clientY: 650 });
    expect(onCorner).toHaveBeenCalledOnce();
  });

  it("will not draw through a calibration the site has moved away from", () => {
    show(from({ t: "origin", at: [77.5, 13.3] }));
    expect(screen.queryByRole("application")).toBeNull();
    expect(screen.getByText(/The site has moved/)).toBeInTheDocument();
  });
});
