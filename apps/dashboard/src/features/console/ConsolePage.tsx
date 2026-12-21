import clsx from "clsx";
import { useMemo, useState } from "react";

import { AlertQueue } from "../alerts/AlertQueue";
import { CriticalBanner } from "../alerts/CriticalBanner";
import { DetailPanel } from "../alerts/DetailPanel";
import { useSession, type SiteGeo } from "../../lib/hooks";
import { draftsFrom } from "../map/editor";
import { MapView } from "../map/MapView";
import { BaselinePanel } from "./BaselinePanel";
import { CameraPanel } from "./CameraPanel";

export function ConsolePage({ site }: { site: SiteGeo }) {
  const session = useSession();
  const [drawing, setDrawing] = useState(false);
  const live = useMemo(
    () => ({
      zones: draftsFrom(site.geojson),
      origin: { lat: site.center[1], lon: site.center[0] },
    }),
    [site],
  );
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px] gap-2">
      <div className="flex min-h-0 min-w-0 flex-col gap-2">
        <div
          className={clsx(
            "hud overflow-hidden",
            // the breach banner is inside, so an alarm still shows over a full-window drawing
            drawing ? "fixed inset-x-2 top-[4.5rem] bottom-2 z-40" : "relative min-h-0 flex-1",
          )}
        >
          <MapView site={site} canEdit={session?.user.role === "admin"} onDrawing={setDrawing} />
          <CriticalBanner />
        </div>
        <div className="flex shrink-0 gap-2">
          <CameraPanel siteId={site.id} live={live} />
          <BaselinePanel />
        </div>
      </div>
      <aside className="flex min-h-0 flex-col gap-2">
        <AlertQueue />
        <DetailPanel />
      </aside>
    </div>
  );
}
