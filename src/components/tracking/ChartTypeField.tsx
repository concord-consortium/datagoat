import clsx from "clsx";
import type { ChartKind } from "../../charts/metricChartConfig";
import fields from "../form/fields.module.css";
import radioCss from "../form/RadioGroup.module.css";
import css from "./CustomMetricForm.module.css";

const OPTIONS: Array<{ value: ChartKind; label: string }> = [
  { value: "bar", label: "Daily values" },
  { value: "donut", label: "Average Goal Achievement" },
];

export interface ChartTypeFieldProps {
  name: string;
  value: ChartKind;
  onChange: (next: ChartKind) => void;
}

export function ChartTypeField({ name, value, onChange }: ChartTypeFieldProps) {
  return (
    <fieldset className={css.typeChooser}>
      <legend className={clsx(fields.fieldLabel, css.typeChooserLegend)}>Graph</legend>
      {OPTIONS.map((o) => (
        <label key={o.value} className={css.typeOption}>
          <input
            type="radio"
            className={radioCss.radio}
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
