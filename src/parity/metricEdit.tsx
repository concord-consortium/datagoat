import { createRoot } from "react-dom/client";
import "../index.css";
import app from "../App.module.css";
import shell from "../routes/AppShell.module.css";
import clsx from "clsx";
import form from "../components/tracking/CustomMetricForm.module.css";
import fields from "../components/form/fields.module.css";
import radio from "../components/form/RadioGroup.module.css";
import { TextField } from "../components/form/TextField";
import { MetricChartPreview } from "../components/tracking/MetricChartPreview";
import { getBaseMetricChartConfig } from "../charts/metricChartConfig";

// Dev-only page for tools/style-parity: a locked field, the custom form's
// Type heading and Scale levels heading, and the chart preview, inside the
// edit form's own container. Not part of the production build.
//
// CustomMetricForm needs the user and metrics contexts, which can't be
// faked outside the app, so the Type group and the Scale levels heading
// copy its markup and classes.
const hydration = getBaseMetricChartConfig("hydration");

createRoot(document.getElementById("root")!).render(
  <div className={app.app}>
    <div className={shell.shell}>
      <main className={shell.main}>
        <div className={form.form}>
          <TextField id="parity-name" label="Metric Name" value="Hydration" locked />
          <fieldset className={form.typeChooser}>
            <legend
              id="parity-type-legend"
              className={clsx(fields.fieldLabel, form.typeChooserLegend)}
            >
              Type
            </legend>
            {["Numeric", "Scale", "Y/N"].map((label, i) => (
              <label key={label} className={form.typeOption}>
                <input
                  type="radio"
                  className={radio.radio}
                  name="parity-type"
                  defaultChecked={i === 0}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <div className={form.levelsBlock}>
            <label id="parity-levels-label" className={fields.fieldLabel}>
              Scale levels
            </label>
          </div>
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
