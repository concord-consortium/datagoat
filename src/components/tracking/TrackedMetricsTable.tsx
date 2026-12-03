import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import PlusCircleIcon from "@/icons/plus-circle.svg?react";
import { If } from "../common/If";
import { SortableMetricRow } from "./SortableMetricRow";
import { makeAnnouncements } from "./announcements";
import type { MetricDefinition } from "../../metrics/types";
import {
  formatLogFrequency,
  type MetricSchedule,
} from "../../types/metricSchedule";
import css from "./TrackedMetricsTable.module.css";
import common from "../common.module.css";
import accordion from "../accordion.module.css";

interface TrackedMetricsTableProps {
  type: "health" | "performance" | "competition";
  heading: string;
  // The full registry for this type. We persist an explicit user-ordered
  // list of ids; metrics not in the user's list still render here when
  // they're in the registry but unchecked, so the user can toggle them.
  // Caller may include user-defined custom metrics here (alongside
  // built-ins) and pass their ids in `customIds` so each custom row
  // renders the custom-metric icon in the Info cell.
  registry: MetricDefinition[];
  // Subset of `registry` ids that are user-defined custom metrics.
  // Drives the custom-metric icon in the Info cell; the Info-cell link
  // target is the same as for built-ins.
  customIds?: ReadonlySet<string>;
  // The user's tracked-metric ordering for this type.
  trackedIds: string[];
  onChangeOrder: (ids: string[]) => void;
  onToggleCheck: (id: string, checked: boolean) => void;
  // The metric's effective schedule (a user override wins over the
  // metric's own). A function, so this table needs no context of its own.
  scheduleFor: (def: MetricDefinition) => MetricSchedule;
  addToHref: string;
  addToLabel: string;
  // Trim the section header's top margin when no intro/welcome block
  // precedes this table (return users), so it doesn't leave an empty gap
  // above the header. Only the first table on a screen sets this.
  tightTop?: boolean;
}

export function TrackedMetricsTable({
  type,
  heading,
  registry,
  customIds,
  trackedIds,
  onChangeOrder,
  onToggleCheck,
  scheduleFor,
  addToHref,
  addToLabel,
  tightTop = false,
}: TrackedMetricsTableProps) {
  // Display order: any metric in trackedIds first (in user-chosen order),
  // followed by registry metrics not yet in the tracked list (so the user
  // can check them on without an extra "add" trip). The drag-reorder UI
  // sorts the union to match the prototype's behaviour.
  const orderedRows = useMemo(() => {
    const map = new Map(registry.map((m) => [m.id, m]));
    const seen = new Set<string>();
    const rows: MetricDefinition[] = [];
    for (const id of trackedIds) {
      const def = map.get(id);
      if (def && !seen.has(id)) {
        rows.push(def);
        seen.add(id);
      }
    }
    for (const def of registry) {
      if (!seen.has(def.id)) {
        rows.push(def);
      }
    }
    return rows;
  }, [registry, trackedIds]);

  const sortableIds = useMemo(() => orderedRows.map((m) => m.id), [orderedRows]);

  // "7 of 14" in the section header. Counts the displayed rows that are
  // checked, not trackedIds itself, so a duplicate or stale id in the
  // profile can't make the count higher than the checked boxes on screen.
  const trackedCount = useMemo(() => {
    const trackedSet = new Set(trackedIds);
    return orderedRows.filter((m) => trackedSet.has(m.id)).length;
  }, [orderedRows, trackedIds]);
  const totalCount = orderedRows.length;

  // Every section starts open, as in the prototype. Not remembered
  // between visits.
  const [open, setOpen] = useState(true);
  const regionId = useId();

  // KeyboardSensor.keyboardCodes override is load-bearing for the
  // requirements a11y contract: Space + Enter both pick up / drop, Escape
  // cancels. Don't strip Enter - keyboard users habitually press Enter on
  // focusable controls and would hit a dead key without it.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: {
        start: ["Space", "Enter"],
        cancel: ["Escape"],
        end: ["Space", "Enter"],
      },
    }),
  );

  const announcements = makeAnnouncements(
    (id) => orderedRows.find((m) => m.id === id)?.name ?? id,
    () => orderedRows.length,
  );

  // Each drag handle aria-describedby's this hint so the same instructions
  // are spoken on focus. Sighted keyboard users see the visible paragraph;
  // SR users hear it on group entry and again on each handle focus.
  const reorderHintId = useId();

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sortableIds.indexOf(String(active.id));
    const newIndex = sortableIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    // Reorder the tracked list. Untracked metrics keep their order at the
    // tail; we splice only across the union and then filter to the
    // currently-tracked ids preserving order.
    const newOrder = arrayMove(sortableIds, oldIndex, newIndex);
    const trackedSet = new Set(trackedIds);
    onChangeOrder(newOrder.filter((id) => trackedSet.has(id)));
  }

  return (
    <section>
      {/* Accordion header, same pattern as LogSection: the toggle button
          sits inside a heading (WAI-ARIA accordion pattern), so each
          section shows in the page's heading outline. */}
      <h2 className={clsx(css.sectionHeading, tightTop && css.tightTop)}>
        <button
          type="button"
          className={clsx(accordion.toggle, css.sectionToggle)}
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen((v) => !v)}
        >
          <span>{heading}</span>
          {/* The visible count is hidden from assistive tech; the
              visually hidden text after it reads better ("7 of 14
              metrics tracked"). */}
          <span className={css.trackedCount} aria-hidden="true">
            (<span className={css.trackedCountCheck} />
            {trackedCount} of {totalCount})
          </span>
          <span className={common.visuallyHidden}>
            , {trackedCount} of {totalCount} metrics tracked
          </span>
          <svg
            className={clsx(accordion.chevron, !open && css.chevronClosed)}
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </h2>
      {/* The region stays mounted because the button's aria-controls
          points at it. Only its contents unmount when the section is
          closed, which keeps hidden rows and drag handles out of the tab
          order. */}
      <div id={regionId}>
        <If condition={open}>
          {/* Reorder instructions are kept in the DOM but visually hidden:
              the prompt was dropped from the visible UI per the design, while
              each drag handle still aria-describedby's this so keyboard / AT
              users hear the shortcut on focus. */}
          <p id={reorderHintId} className={common.visuallyHidden}>
            Drag the handle to reorder, or focus a handle and press Space, then
            use the arrow keys to move (Escape to cancel).
          </p>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            accessibility={{ announcements }}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={sortableIds}
              strategy={verticalListSortingStrategy}
            >
              <table className={css.dataTable}>
                <thead>
                  <tr>
                    <th className={css.colDrag}></th>
                    <th>
                      <span className={css.trackLabel}>Track</span>
                    </th>
                    <th>Metric</th>
                    <th>Info</th>
                    <th>Edit</th>
                  </tr>
                </thead>
                <tbody>
                  {orderedRows.map((m) => (
                    <SortableMetricRow
                      key={m.id}
                      id={m.id}
                      name={m.name}
                      type={type}
                      Icon={m.Icon}
                      checked={trackedIds.includes(m.id)}
                      onToggleCheck={() =>
                        onToggleCheck(m.id, !trackedIds.includes(m.id))
                      }
                      reorderHintId={reorderHintId}
                      isCustom={customIds?.has(m.id)}
                      scheduleLabel={formatLogFrequency(scheduleFor(m))}
                    />
                  ))}
                </tbody>
              </table>
            </SortableContext>
          </DndContext>
          <Link to={addToHref} className={css.addMeasurementBtn}>
            <PlusCircleIcon />
            {addToLabel}
          </Link>
        </If>
      </div>
    </section>
  );
}
