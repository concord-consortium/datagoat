import { Link } from "react-router-dom";
import css from "./DashLogHeader.module.css";

import CalendarIcon from "@/icons/calendar.svg?react";

// Non-breaking space (U+00A0) - keeps the highlight pill from wrapping
// onto its own line at narrow widths, matching the prototype's HTML at
// line 4196 where &nbsp; brackets the .status-highlight span.
const NBSP = "\u00A0";

interface DashLogHeaderProps {
  // Free text status, e.g. "Log your 5 metrics for today."
  status: string;
  // Optional highlight phrase rendered with the .statusHighlight bold
  // accent color. Inserted via {pre}{highlight}{post} so the parent can
  // pick exactly which span gets bolded.
  pre?: string;
  highlight?: string;
  post?: string;
}

export function DashLogHeader({
  status,
  pre,
  highlight,
  post,
}: DashLogHeaderProps) {
  // Lead the accessible name with the visible status so WCAG 2.5.3
  // (Label in Name) is satisfied: voice control "click log your 5
  // remaining metrics" must match the visible text.
  const label = `${status} Go to Metrics Data Entry Log.`;

  const preHasTrailingSpace = !!pre && /\s$/.test(pre);
  const postHasLeadingSpace = !!post && /^\s/.test(post);
  const trimmedPre = pre?.replace(/\s+$/, "") ?? "";
  const trimmedPost = post?.replace(/^\s+/, "") ?? "";

  return (
    <Link
      to="/log"
      className={css.dashLogHeader}
      aria-label={label}
      data-skip-link-exclude
      data-tour="dash-log-today"
    >
      <div className={css.dashLogNavBtn} aria-hidden="true">
        <CalendarIcon />
      </div>
      <p className={css.dashLogStatus}>
        {highlight ? (
          <>
            {trimmedPre}
            {preHasTrailingSpace && NBSP}
            <span className={css.statusHighlight}>{highlight}</span>
            {postHasLeadingSpace && NBSP}
            {trimmedPost}
          </>
        ) : (
          status
        )}
      </p>
    </Link>
  );
}
