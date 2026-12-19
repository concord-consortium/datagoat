import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";
import { If } from "../common/If";
import fields from "../form/fields.module.css";
import type { HealthEntry } from "../../types/data";
import css from "./DayNote.module.css";

const NOTE_MAX_LENGTH = 10000;
const COUNTER_FROM = 9000;

export interface DayNoteProps {
  entry: HealthEntry;
  save: (partial: Pick<HealthEntry, "note" | "dayEmoji">) => void;
  // Until the day's entry loads, a draft could overwrite a note the student never saw.
  disabled?: boolean;
}

// Emoji_Presentation and U+FE0F leave out symbols that default to text, like
// © from Option+G; U+20E3 is the keycap in 1️⃣.
const EMOJI = /\p{Emoji_Presentation}|\uFE0F|\u20E3/u;

// Whole graphemes, so a skin-toned thumb, a flag or a keycap counts as one emoji.
function emojisIn(text: string): string[] {
  const segments = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text);
  return [...segments].map((s) => s.segment).filter((g) => EMOJI.test(g));
}

// Browsers can't open the emoji keyboard for the student, so say how to reach it.
function emojiHint(): string {
  if (window.matchMedia("(pointer: coarse)").matches) return "Switch to your keyboard's emoji pane";
  if (/Mac/.test(navigator.platform)) return "Press Control+Command+Space for emoji";
  if (/Win/.test(navigator.platform)) return "Press Windows+. for emoji";
  return "Use your keyboard's emoji picker";
}

// The note keeps a local draft and saves it when focus leaves the note block,
// the page is hidden, or the component unmounts (the page keys it by date), so
// nothing typed is lost and nothing is written per keystroke.
export function DayNote({ entry, save, disabled = false }: DayNoteProps) {
  const noteId = useId();
  const labelId = useId();
  const hintId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState(entry.note ?? "");
  const [editing, setEditing] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const [choosingEmoji, setChoosingEmoji] = useState(false);

  // Read by the unmount save, which must see the latest values.
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const saveRef = useRef(save);
  saveRef.current = save;
  // The stored note as this component last knew it; skips writing it back unchanged.
  const savedRef = useRef(entry.note);

  function commit() {
    const draft = draftRef.current;
    const next = draft.trim() === "" ? undefined : draft;
    if (next === savedRef.current) return;
    savedRef.current = next;
    saveRef.current({ note: next });
  }

  // Turning the phone changes where the text wraps.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || editing) return;
    const observer = new ResizeObserver(() => setOverflowing(el.scrollHeight > el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [editing]);

  // A change from another device replaces the draft unless the student has
  // edited it; writing back an untouched draft would undo that change.
  useEffect(() => {
    const untouched = draftRef.current === (savedRef.current ?? "");
    savedRef.current = entry.note;
    if (!editing || untouched) setDraft(entry.note ?? "");
  }, [entry.note]);

  // Closing or reloading the page doesn't blur the note or unmount it.
  // flushSync records the save before DataContext flushes on the same event.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushSync(commit);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      commit();
    };
  }, []);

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
    <section className={css.dayNote} aria-labelledby={labelId} data-tour="log-day-note">
      <div className={css.header}>
        <label id={labelId} htmlFor={noteId} className={css.label}>
          Notes
        </label>
        <span className={css.emojiSlot}>
          <input
            type="text"
            className={css.emoji}
            aria-label="Day emoji"
            aria-describedby={hintId}
            disabled={disabled}
            placeholder="🙂"
            value={entry.dayEmoji ?? ""}
            onChange={(e) => onEmojiChange(e.target.value)}
            onFocus={() => setChoosingEmoji(true)}
            onBlur={() => setChoosingEmoji(false)}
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
              disabled={disabled}
              onClick={() => save({ dayEmoji: undefined })}
            >
              ×
            </button>
          </If>
        </span>
      </div>
      {/* Always rendered: screen readers read a description only at focus. */}
      <p id={hintId} className={css.emojiHint} hidden={!choosingEmoji}>
        {emojiHint()}
      </p>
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
            disabled={disabled}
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
