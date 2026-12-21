import { useEffect, useId, useRef, useState } from "react";
import { Keyboard, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { inputCls } from "@/components/common";

const BLOCKED_INPUT_TYPES = new Set([
  "insertFromPaste",
  "insertFromPasteAsQuotation",
  "insertFromDrop",
  "insertFromYank",
]);

/** Max characters allowed in a single non-IME change event (blocks scripted/extension bulk inserts). */
const MAX_SINGLE_INSERT = 15;

export interface TypingOnlyTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> {
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}

/**
 * Essay textarea that allows manual typing only and blocks copy, cut, paste,
 * drag-and-drop, context-menu paste, paste shortcuts, and large single-event inserts.
 */
export function TypingOnlyTextarea({
  value,
  onChange,
  hint = "Ketik langsung — copy/paste dan drag-drop dinonaktifkan.",
  className,
  disabled,
  onPaste,
  onDrop,
  onDragOver,
  onCopy,
  onCut,
  onContextMenu,
  onKeyDown,
  onBeforeInput,
  onCompositionStart,
  onCompositionEnd,
  ...rest
}: TypingOnlyTextareaProps) {
  const hintId = useId();
  const [warning, setWarning] = useState<string | null>(null);
  const composingRef = useRef(false);
  const lastToastAtRef = useRef(0);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current !== null) window.clearTimeout(clearTimerRef.current);
    };
  }, []);

  const blockWithMessage = (msg: string) => {
    if (disabled) return;
    setWarning(msg);
    if (clearTimerRef.current !== null) window.clearTimeout(clearTimerRef.current);
    clearTimerRef.current = window.setTimeout(() => setWarning(null), 3500);
    const now = Date.now();
    if (now - lastToastAtRef.current > 2000) {
      lastToastAtRef.current = now;
      toast.warning(msg);
    }
  };

  return (
    <div className="space-y-1.5">
      <textarea
        {...rest}
        disabled={disabled}
        value={value}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-describedby={hintId}
        className={cn(inputCls, className)}
        onCompositionStart={(e) => {
          composingRef.current = true;
          onCompositionStart?.(e);
        }}
        onCompositionEnd={(e) => {
          composingRef.current = false;
          onCompositionEnd?.(e);
        }}
        onPaste={(e) => {
          e.preventDefault();
          blockWithMessage("Tempel (paste) dinonaktifkan. Silakan ketik jawaban Anda langsung.");
          onPaste?.(e);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          onDragOver?.(e);
        }}
        onDrop={(e) => {
          e.preventDefault();
          blockWithMessage("Drag & drop teks dinonaktifkan. Silakan ketik jawaban Anda langsung.");
          onDrop?.(e);
        }}
        onCopy={(e) => {
          e.preventDefault();
          blockWithMessage("Copy dinonaktifkan pada kolom jawaban esai.");
          onCopy?.(e);
        }}
        onCut={(e) => {
          e.preventDefault();
          blockWithMessage("Cut dinonaktifkan pada kolom jawaban esai.");
          onCut?.(e);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          blockWithMessage("Menu klik kanan dinonaktifkan. Silakan ketik jawaban Anda langsung.");
          onContextMenu?.(e);
        }}
        onKeyDown={(e) => {
          const key = e.key.toLowerCase();
          const isPasteCombo = (e.ctrlKey || e.metaKey) && key === "v";
          const isShiftInsert = e.shiftKey && e.key === "Insert";
          const isCopyOrCutCombo = (e.ctrlKey || e.metaKey) && (key === "c" || key === "x");
          if (isPasteCombo || isShiftInsert) {
            e.preventDefault();
            blockWithMessage("Tempel (paste) dinonaktifkan. Silakan ketik jawaban Anda langsung.");
            return;
          }
          if (isCopyOrCutCombo) {
            e.preventDefault();
            blockWithMessage("Copy/cut dinonaktifkan pada kolom jawaban esai.");
            return;
          }
          onKeyDown?.(e);
        }}
        onBeforeInput={(e) => {
          const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
          if (inputType && BLOCKED_INPUT_TYPES.has(inputType)) {
            e.preventDefault();
            blockWithMessage("Tempel (paste) dan drag-drop dinonaktifkan. Silakan ketik langsung.");
            return;
          }
          onBeforeInput?.(e);
        }}
        onChange={(e) => {
          const next = e.target.value;
          if (!composingRef.current && next.length - value.length > MAX_SINGLE_INSERT) {
            blockWithMessage("Input teks sekaligus terlalu panjang terdeteksi. Silakan ketik secara manual.");
            return;
          }
          onChange(next);
        }}
      />
      <p
        id={hintId}
        className={cn(
          "flex items-center gap-1.5 text-xs",
          warning ? "font-medium text-amber-700 dark:text-amber-300" : "text-muted-foreground",
        )}
        role={warning ? "alert" : undefined}
      >
        {warning ? (
          <>
            <ShieldAlert className="size-3.5 shrink-0" /> {warning}
          </>
        ) : (
          <>
            <Keyboard className="size-3.5 shrink-0" /> {hint}
          </>
        )}
      </p>
    </div>
  );
}
