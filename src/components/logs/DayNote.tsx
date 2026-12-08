import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import clsx from "clsx";
import { If } from "../common/If";
import fields from "../form/fields.module.css";
import type { HealthEntry } from "../../types/data";
import css from "./DayNote.module.css";

const NOTE_MAX_LENGTH = 10000;
const COUNTER_FROM = 9000;

export type DayNoteFields = Pick<HealthEntry, "note" | "dayEmoji">;

export interface DayNoteProps {
  entry: HealthEntry;
  save: (partial: DayNoteFields) => void;
}

function storedNote(draft: string): string | undefined {
  return draft.trim() === "" ? undefined : draft;
}

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

// Whole graphemes, so a skin-toned thumb or a flag counts as one emoji.
function emojisIn(text: string): string[] {
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  return [...segments].map((s) => s.segment).filter((g) => EMOJI.test(g));
}

// The note and its Save button, plus the day's emoji. The note keeps a local
// draft and saves when focus leaves the note block or the component unmounts
// (the page keys it by date), so nothing typed is lost and nothing is written
// per keystroke.
export function DayNote({ entry, save }: DayNoteProps) {
  const noteId = useId();
  const labelId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(entry.note ?? "");
  const [editing, setEditing] = useState(false);
  const [overflowing, setOverflowing] = useState(false);

  // Read by the unmount save, which must see the latest values.
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const saveRef = useRef(save);
  saveRef.current = save;
  // The stored note as this component last knew it; skips writing it back unchanged.
  const savedRef = useRef(entry.note);

  function commit() {
    const next = storedNote(draftRef.current);
    if (next === savedRef.current) return;
    savedRef.current = next;
    saveRef.current({ note: next });
  }

  useEffect(() => {
    savedRef.current = entry.note;
    if (!editing) setDraft(entry.note ?? "");
  }, [entry.note]);

  useEffect(() => () => commit(), []);

  // Editing grows the box to fit; otherwise CSS caps it at two lines and the
  // fade shows only when text is cut off.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (editing) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
      setOverflowing(false);
    } else {
      el.style.height = "";
      setOverflowing(el.scrollHeight > el.clientHeight);
    }
  }, [editing, draft]);

  // The slot holds one emoji, so a new one arrives next to the current one;
  // keep whichever is new.
  function onEmojiChange(text: string) {
    if (text === "") {
      if (entry.dayEmoji !== undefined) save({ dayEmoji: undefined });
      return;
    }
    const picked = emojisIn(text).find((g) => g !== entry.dayEmoji);
    if (picked) save({ dayEmoji: picked });
  }

  function onBlur(e: FocusEvent<HTMLDivElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    commit();
    setEditing(false);
  }

  return (
    <section className={css.dayNote} aria-labelledby={labelId}>
      <div className={css.header}>
        <label id={labelId} htmlFor={noteId} className={css.label}>
          Notes
        </label>
        <input
          type="text"
          className={css.emoji}
          aria-label="Day emoji"
          placeholder="🙂"
          value={entry.dayEmoji ?? ""}
          onChange={(e) => onEmojiChange(e.target.value)}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
        />
        <If condition={entry.dayEmoji !== undefined}>
          <button
            type="button"
            className={css.clearEmoji}
            aria-label="Clear day emoji"
            onClick={() => save({ dayEmoji: undefined })}
          >
            ×
          </button>
        </If>
      </div>
      <div className={css.noteBlock} onFocus={() => setEditing(true)} onBlur={onBlur}>
        <div className={clsx(css.noteFrame, !editing && css.collapsed, overflowing && css.overflowing)}>
          <textarea
            id={noteId}
            ref={textareaRef}
            className={clsx(fields.fieldInput, css.note)}
            value={draft}
            maxLength={NOTE_MAX_LENGTH}
            rows={2}
            placeholder="How did today go?"
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>
        <If condition={draft.length > COUNTER_FROM}>
          <p className={css.counter}>
            {draft.length.toLocaleString("en-US")} / {NOTE_MAX_LENGTH.toLocaleString("en-US")}
          </p>
        </If>
        <If condition={editing}>
          <button
            type="button"
            className={css.save}
            // Keeps a tap from blurring the note, and hiding this button, before the click lands.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
          >
            Save
          </button>
        </If>
      </div>
    </section>
  );
}
