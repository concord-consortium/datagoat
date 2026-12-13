import type { CSSProperties, ComponentType, SVGProps } from "react";
import { Link } from "react-router-dom";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import DragDots from "@/icons/drag-dots.svg?react";
import InfoCircleIcon from "@/icons/info-circle.svg?react";
import CustomMetricIcon from "@/icons/custom-metric.svg?react";
import EditIcon from "@/icons/edit.svg?react";
import css from "./TrackedMetricsTable.module.css";

interface SortableMetricRowProps {
  id: string;
  name: string;
  type: "health" | "performance" | "competition";
  checked: boolean;
  Icon?: ComponentType<SVGProps<SVGSVGElement>>;
  onToggleCheck: () => void;
  // Id of the visible reorder-instructions paragraph rendered once per
  // table; the drag handle aria-describedby's it so SR users hear the
  // keyboard shortcut summary on focus.
  reorderHintId: string;
  // True for user-defined custom metrics. Affects only the Info-cell
  // icon (CustomMetricIcon instead of the built-in's Icon).
  isCustom?: boolean;
  // Label from `formatLogFrequency`.
  scheduleLabel: string;
  // Marks this row's controls for the guided tour (one row per page).
  tourTargets?: boolean;
}

export function SortableMetricRow({
  id,
  name,
  type,
  checked,
  Icon,
  onToggleCheck,
  reorderHintId,
  isCustom = false,
  scheduleLabel,
  tourTargets = false,
}: SortableMetricRowProps) {
  const tour = (id: string) => (tourTargets ? id : undefined);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const MetricIcon = Icon ?? InfoCircleIcon;

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={isDragging ? css.dragging : undefined}
    >
      <td className={css.colDrag}>
        <button
          type="button"
          className={css.dragHandle}
          aria-label={`Reorder ${name}`}
          {...attributes}
          {...listeners}
          aria-describedby={Array.from(
            new Set(
              [
                ...(attributes["aria-describedby"]?.split(/\s+/) ?? []),
                reorderHintId,
              ].filter(Boolean)
            )
          ).join(" ")}
          data-tour={tour("setup-drag-handle")}
        >
          <DragDots />
        </button>
      </td>
      <td>
        <input
          type="checkbox"
          className={css.trackCheck}
          checked={checked}
          onChange={onToggleCheck}
          aria-label={`Track ${name}`}
          data-tour={tour("setup-track-check")}
        />
      </td>
      <td className={css.metricName} title={name} data-tour={tour("setup-metric-name")}>
        {/* Definition link: same destination (MetricDetail) as the info
            icon, so the label and icon both open the metric's
            definition. backTo returns the user to /setup/tracking. */}
        <Link
          to={`/${type}/${id}`}
          state={{ backTo: "/setup/tracking" }}
          className={css.definitionLink}
        >
          {name}
        </Link>
        {/* Outside the link so the link's accessible name stays the
            metric name. */}
        <span className={css.metricSchedule}>Log: {scheduleLabel}</span>
      </td>
      <td>
        {/* Info link: same destination (MetricDetail) for both
            built-ins and customs. Customs use the custom-metric icon
            here so the row carries a visible "this is a custom" cue
            in addition to functioning as the chart-detail link. */}
        <Link
          to={`/${type}/${id}`}
          // Pass backTo via location state so MetricDetail's back chevron
          // returns the user to /setup/tracking instead of bouncing them
          // to the log page (the registry default for that detail route).
          state={{ backTo: "/setup/tracking" }}
          className={css.metricInfoBtn}
          aria-label={`${name} info`}
          data-tour={tour("setup-info-btn")}
        >
          {isCustom ? <CustomMetricIcon /> : <MetricIcon />}
        </Link>
      </td>
      <td>
        {/* Edit-icon cell: links to the metric's edit form (custom
            metrics open CustomMetricForm, built-ins open
            MetricOverrideForm). Shown on every row, tracked or not, so
            the user can set up a metric before tracking it. */}
        <Link
          to={`/add-metric/${type}/${id}`}
          className={css.metricInfoBtn}
          aria-label={`Edit ${name}`}
          data-tour={tour("setup-edit-btn")}
        >
          <EditIcon aria-hidden="true" />
        </Link>
      </td>
    </tr>
  );
}
