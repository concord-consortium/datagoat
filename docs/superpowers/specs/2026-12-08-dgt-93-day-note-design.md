# DGT-93: Metadata for the Day — design

## Goal

Let a student attach a free-text note and a one-emoji summary to any day on the Metrics Data Entry Log, so they can record context their metric values don't capture.

There is no prototype or visual design for this screen element; the Jira story is the spec.

## Decisions

- **Storage:** two optional fields on the day's existing `HealthEntry` (`users/{uid}/healthEntries/{date}`).
- **Emoji:** chosen with the device's own emoji keyboard; no in-app picker.
- **Saving:** Save button, plus save on blur, date change, and leaving the page. Nothing typed is lost.
- **CODAP export:** unchanged. Notes and emoji are not exported in this story.

Rejected:

- A separate `dayNotes/{date}` collection: cleaner separation, but duplicates DataContext's subscription, pending-overlay, and debounce machinery for two fields.
- A map on the user profile: unbounded growth toward Firestore's 1 MB document limit.

## Data model

`HealthEntry` (`src/types/data.ts`) gains:

```ts
note?: string;      // up to 10,000 characters; absent = no note
dayEmoji?: string;  // a single emoji grapheme; absent = none
```

- No migration and no `CURRENT_HEALTH_ENTRY_VERSION` bump: both are optional and absence is the canonical empty state.
- An emptied note or emoji is written as `undefined`, which `withDeleteSentinels` turns into `deleteField()`. Empty strings are never stored.
- Both are top-level scalars, so `reduceHealthPartial` reconciles them through its generic `deepEqual` branch. No DataContext changes.
- Completeness (`buildWasLogged` / `dayChipState`) is per metric, so a day with only a note stays "none". The CODAP export builds columns from metrics, so neither field appears there.

## Component: `DayNote`

New `src/components/logs/DayNote.tsx` (+ `.module.css`). Props: the current `HealthEntry` for the displayed date, and a `save(partial)` callback that the page binds to `setHealthEntry(date, partial)`. This is the same props-only pattern `LogMetricRow` uses (`setValue`, `setAvailability`), so the component is tested without mocking DataContext.

Rendered in `MetricsDataEntryLog` between `DateNav` and the first `LogSection`, keyed by date so switching dates remounts it.

### Header

- "NOTES" label, styled like the section headings.
- Emoji slot beside it: a small text input showing the saved emoji, or a muted placeholder face when empty. On phones, focusing it opens the keyboard, where the student switches to the emoji pane.
  - HTML has no emoji keyboard mode, so the slot is a plain text input; the student switches to the emoji pane themselves.
  - On input, keep the most recently typed emoji grapheme (`Intl.Segmenter`, so 👍🏽 and flag sequences count as one; an emoji is a grapheme containing `\p{Extended_Pictographic}` or `\p{Regional_Indicator}`). Typing a second emoji replaces the first. Non-emoji input is ignored.
  - Saves immediately on a valid pick. Deleting it (backspace to empty) clears it.
  - A clear (×) button appears when an emoji is set; it deletes the field.
  - Accessible names: "Day emoji" and "Clear day emoji".

### Note field

- `<textarea>` with `maxLength={10000}`, labelled by the visible "NOTES" header (the date is already announced by the date bar).
- **Unfocused:** shows the first two lines. When there is more, a gradient over the bottom of the box fades it out (an overlay, so the border doesn't fade). Empty shows a placeholder ("How did today go?").
- **Focused:** grows to fit its content, pushing the metric sections down. AppShell's existing `focusin` handler keeps it scrolled into view above the keyboard.
- A character counter appears once the note passes 9,000 characters.

### Save button

- Shown while focus is anywhere in the note block (the textarea or the Save button itself), so keyboard users can Tab to it.
- Pressing it blurs whatever has focus, which dismisses the mobile keyboard and triggers the save below. There is one save path, so Save and blur can't write twice.
- `onMouseDown` prevents the default so a tap doesn't blur the textarea, and hide the button, before the click lands.

### Saving

- Typing updates local draft state only; nothing is written per keystroke.
- The draft is written with `save({ note })` when:
  - focus leaves the note block (Save, tapping elsewhere, Tab away);
  - the component unmounts with an unsaved draft (date change via DateNav, or navigating away).
- A write is skipped when the trimmed-empty or unchanged draft matches what is stored. Whitespace-only becomes `undefined`.
- The draft resyncs from the entry when the stored value changes and the field isn't focused (e.g. an edit from another device).

## Error handling

Inherits DataContext's: optimistic overlay, debounced flush, and its existing error logging. Out-of-window dates can't be shown on the log page, so `setHealthEntry`'s window guard is never hit from here.

## Testing

`DayNote.test.tsx`:

- Unfocused shows the collapsed state; focus expands it and shows Save.
- Save writes the note and blurs the textarea.
- Blur writes; unmount with an unsaved draft writes; an unchanged draft writes nothing.
- Whitespace-only and emptied notes write `undefined`.
- `maxLength` is 10,000; the counter appears past 9,000.
- Emoji: a typed emoji saves, a second one replaces it, multi-codepoint emoji (skin tone, flag) count as one, non-emoji input is ignored, and both backspace-to-empty and the clear button write `undefined`.

`MetricsDataEntryLog.test.tsx`:

- `DayNote` sits between the date bar and Daily Metrics.
- A day with metrics due and only a note still reports "No metrics entered for this day."

`DataContext` tests: a `note` / `dayEmoji` partial round-trips and is reconciled.

## Out of scope

- CODAP export of notes or emoji.
- An in-app emoji picker.
- Showing notes anywhere other than the log page (dashboard, calendar, detail screens).
