/* Shared surfaces. Form and action controls live in controls.jsx, tokens in src/theme.css. */

/** Standard panel/card surface. */
export function Card({ className = "", children, ...rest }) {
  return (
    <div
      className={`rounded-xl border border-zinc-800 bg-zinc-900 p-4 ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}

/** KPI tile. `big` for headline figures, `tone="emerald"` for positive net. */
export function Kpi({ label, value, tone, big }) {
  return (
    <div className="rounded-lg bg-zinc-900 p-3.5">
      <div className="mb-1.5 text-caption text-zinc-500">{label}</div>
      <div
        className={`font-mono tabular-nums ${big ? "text-metric" : "text-value"} font-medium ${
          tone === "emerald" ? "text-emerald-400" : "text-zinc-100"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

/** Small swatch + label, e.g. chart legends. */
export function Legend({ color, label }) {
  return (
    <span className="flex items-center gap-1.5 text-caption text-zinc-400">
      <span className={`h-2 w-2 rounded-sm ${color}`} />
      {label}
    </span>
  );
}

export { StatusBadge as Badge, Button, IconButton, SaveButton, SearchField, StatusBadge, TextField } from "./controls.jsx";

/** Centered empty / informational state inside a bordered card. */
export function EmptyState({ icon, title, children, action }) {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-xl border border-zinc-800 bg-zinc-900 p-8 text-center">
      {icon && (
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-zinc-800 text-zinc-400">
          {icon}
        </div>
      )}
      <h3 className="text-section font-medium">{title}</h3>
      {children && (
        <p className="mt-1.5 text-body leading-reading text-zinc-400">{children}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
