import { useId, useRef } from "react";
import { Check, LoaderCircle, Save, Search, X } from "lucide-react";
import "./controls.css";

// Keep native button semantics. Form submits opt in explicitly.
export function Button({ variant = "secondary", size = "normal", type = "button", busy, disabled, className = "", ...props }) {
  return <button type={type} className={`ui-btn ${className}`.trim()} data-variant={variant} data-size={size}
    disabled={disabled || busy} aria-busy={busy} {...props} />;
}

export function IconButton({ label, children, ...props }) {
  return <Button variant="icon" aria-label={label} {...props}>{children}</Button>;
}

// Pages own authorization, validation and the save request. Only share the visible states.
export function SaveButton({ dirty, saved, busy, failed, children = "บันทึก", disabled, className = "", ...props }) {
  const done = saved && !busy && !dirty && !failed;
  const Icon = busy ? LoaderCircle : done ? Check : Save;
  return <Button variant="primary" busy={busy} disabled={disabled || !dirty}
    className={`ui-save ${className}`.trim()} data-saved={done || undefined} {...props}>
    <Icon size={15} className={busy ? "ui-spin" : undefined} aria-hidden="true" />
    {busy ? "กำลังบันทึก…" : failed ? "ลองบันทึกอีกครั้ง" : done ? "บันทึกแล้ว" : children}
  </Button>;
}

export function StatusBadge({ tone = "neutral", className = "", children }) {
  return <span className={`ui-status ${className}`.trim()} data-tone={tone}>{children}</span>;
}

export function SearchField({ label, value, onChange, clearLabel = "ล้างคำค้น", inputRef, className = "", ...props }) {
  const localRef = useRef(null);
  const ref = inputRef ?? localRef;
  const clear = () => {
    ref.current?.focus();
    onChange("");
  };
  return <div className={`ui-search ${className}`.trim()}>
    <Search size={15} aria-hidden="true" />
    <input {...props} ref={ref} type="search" aria-label={label} value={value ?? ""}
      onChange={event => onChange(event.target.value)} />
    {value && !props.disabled && !props.readOnly && <IconButton label={clearLabel} size="compact" onClick={clear}><X size={14} aria-hidden="true" /></IconButton>}
  </div>;
}

export function TextField({ label, id, hint, error, className = "", ...props }) {
  const generated = useId();
  const fieldId = id ?? generated;
  const description = [props["aria-describedby"], hint && `${fieldId}-hint`, error && `${fieldId}-error`].filter(Boolean).join(" ");
  return <div className={`ui-field ${className}`.trim()}>
    <label htmlFor={fieldId}>{label}</label>
    <input type="text" {...props} id={fieldId} aria-describedby={description || undefined}
      aria-invalid={error ? true : props["aria-invalid"]} />
    {hint && <small id={`${fieldId}-hint`}>{hint}</small>}
    {error && <small role="alert" id={`${fieldId}-error`}>{error}</small>}
  </div>;
}
