import { createRoot } from "react-dom/client";
import { MemoryRouter, Link } from "react-router-dom";
import "../index.css";
import app from "../App.module.css";
import shell from "../routes/AppShell.module.css";
import screen from "../components/tracking/TrackedDataSetup.module.css";
import { TrackedMetricsTable } from "../components/tracking/TrackedMetricsTable";
import { HEALTH_METRICS } from "../metrics/healthMetrics";
import { ADDABLE_HEALTH } from "../metrics/addableMetrics";
import { resolveSchedule } from "../types/metricSchedule";
import PlusCircleIcon from "@/icons/plus-circle.svg?react";

// Dev-only page for tools/style-parity: the real Wellness table, fixed data,
// the setup page's own containers. Not part of the production build.
//
// TrackedDataSetup itself needs the user and auth contexts, which can't be
// faked outside the app, so this page renders its parts: the add button
// (same markup and classes as TrackedDataSetup, return-user spacing) and
// the first section's table.
const noop = () => {};

createRoot(document.getElementById("root")!).render(
  <MemoryRouter>
    <div className={app.app}>
      <div className={shell.shell}>
        <main className={shell.main}>
          <div className={screen.screenContent}>
            <Link
              to="/add-metric/new"
              className={`${screen.addMeasurementBtn} ${screen.tightTop}`}
            >
              <PlusCircleIcon />
              Add Personal Metric
            </Link>
            <TrackedMetricsTable
              type="health"
              heading="Wellness Metrics"
              registry={[...HEALTH_METRICS, ...ADDABLE_HEALTH]}
              trackedIds={HEALTH_METRICS.map((m) => m.id)}
              onChangeOrder={noop}
              onToggleCheck={noop}
              scheduleFor={(def) => resolveSchedule(def.schedule)}
            />
          </div>
        </main>
      </div>
    </div>
  </MemoryRouter>,
);
