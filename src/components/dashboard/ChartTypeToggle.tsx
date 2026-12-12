import clsx from "clsx";
import BarsIcon from "@/icons/chart-bars.svg?react";
import DonutIcon from "@/icons/chart-donut.svg?react";
import { CHART_KIND_LABEL, type ChartKind } from "../../charts/metricChartConfig";
import picker from "./TimeRangePicker.module.css";
import css from "./ChartTypeToggle.module.css";

const OPTIONS = [
  { value: "bar", label: CHART_KIND_LABEL.bar, Icon: BarsIcon },
  { value: "donut", label: CHART_KIND_LABEL.donut, Icon: DonutIcon },
] as const;

export interface ChartTypeToggleProps {
  value: ChartKind;
  onChange: (next: ChartKind) => void;
  ariaLabel: string;
}

export function ChartTypeToggle({ value, onChange, ariaLabel }: ChartTypeToggleProps) {
  return (
    <div className={clsx(picker.timeRangePicker, css.toggle)} role="group" aria-label={ariaLabel}>
      {OPTIONS.map(({ value: v, label, Icon }) => (
        <button
          key={v}
          type="button"
          className={clsx(picker.timeRangeBtn, css.btn, value === v && picker.active)}
          aria-pressed={value === v}
          aria-label={label}
          onClick={() => onChange(v)}
        >
          <Icon className={css.icon} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
