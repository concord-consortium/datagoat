import { createRoot } from "react-dom/client";
import "../index.css";
import app from "../App.module.css";
import shell from "../routes/AppShell.module.css";
import form from "../components/tracking/CustomMetricForm.module.css";
import { TextField } from "../components/form/TextField";
import { MetricChartPreview } from "../components/tracking/MetricChartPreview";
import { getBaseMetricChartConfig } from "../charts/metricChartConfig";

// Dev-only page for tools/style-parity: a locked field and the chart
// preview, inside the edit form's own container. Not part of the
// production build.
const hydration = getBaseMetricChartConfig("hydration");

createRoot(document.getElementById("root")!).render(
  <div className={app.app}>
    <div className={shell.shell}>
      <main className={shell.main}>
        <div className={form.form}>
          <TextField id="parity-name" label="Metric Name" value="Hydration" locked />
          <MetricChartPreview
            metricId="hydration"
            name="Hydration"
            config={hydration}
            random={hydration.random}
            goal={3}
          />
        </div>
      </main>
    </div>
  </div>,
);
