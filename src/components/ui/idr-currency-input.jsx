import { useRef } from "react";

export function parseIdrDigits(val) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "";
    return String(Math.max(0, Math.round(val)));
  }
  const digits = String(val).replace(/\D+/g, "");
  if (!digits) return "";
  return digits.replace(/^0+(?=\d)/, "");
}

export function formatIdrDigits(val) {
  const digits = parseIdrDigits(val);
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function IdrCurrencyInput({
  value,
  onValueChange,
  placeholder = "0",
  className = "",
  ...rest
}) {
  const inputRef = useRef(null);

  const handleChange = (e) => {
    const raw = e.target.value;
    const selStart = e.target.selectionStart ?? raw.length;
    const digitsBeforeCaret = raw.slice(0, selStart).replace(/\D+/g, "").length;
    const nextDigits = parseIdrDigits(raw);
    const nextFormatted = formatIdrDigits(nextDigits);

    onValueChange?.(nextDigits);

    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el || document.activeElement !== el) return;
      if (digitsBeforeCaret === 0) {
        el.setSelectionRange(0, 0);
        return;
      }
      let seenDigits = 0;
      let nextPos = nextFormatted.length;
      for (let i = 0; i < nextFormatted.length; i += 1) {
        if (/\d/.test(nextFormatted[i])) {
          seenDigits += 1;
        }
        if (seenDigits >= digitsBeforeCaret) {
          nextPos = i + 1;
          break;
        }
      }
      el.setSelectionRange(nextPos, nextPos);
    });
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={formatIdrDigits(value)}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      {...rest}
    />
  );
}
