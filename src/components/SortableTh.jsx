import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export function toggleSort(prev, key, defaultDir = "asc") {
  if (prev?.key === key) {
    return { key, dir: prev.dir === "asc" ? "desc" : "asc" };
  }
  return { key, dir: defaultDir };
}

export function compareSortValues(a, b, dir = "asc", type = "auto") {
  const mult = dir === "desc" ? -1 : 1;
  const isEmpty = (v) =>
    v === null || v === undefined || v === "" || (typeof v === "number" && Number.isNaN(v));
  const emptyA = isEmpty(a);
  const emptyB = isEmpty(b);
  if (emptyA && emptyB) return 0;
  // Always push missing/empty values to the bottom
  if (emptyA) return 1;
  if (emptyB) return -1;

  if (type === "date") {
    const ta = a instanceof Date ? a.getTime() : Date.parse(String(a)) || 0;
    const tb = b instanceof Date ? b.getTime() : Date.parse(String(b)) || 0;
    if (!ta && !tb) return 0;
    if (!ta) return 1;
    if (!tb) return -1;
    return (ta - tb) * mult;
  }

  if (type === "number" || (type === "auto" && typeof a === "number" && typeof b === "number")) {
    return (Number(a) - Number(b)) * mult;
  }

  return String(a).localeCompare(String(b), "id", { numeric: true, sensitivity: "base" }) * mult;
}

export function SortableTh({
  label,
  sortKey,
  sort,
  onSort,
  defaultDir = "asc",
  align = "left",
  className = "",
  buttonClassName = "",
  title,
  style,
  children,
}) {
  const isActive = sort?.key === sortKey;
  const dir = isActive ? sort.dir : null;
  const justifyCls =
    align === "right" ? "justify-end text-right" : align === "center" ? "justify-center text-center" : "justify-start text-left";
  const Icon = !isActive ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;

  return (
    <th
      aria-sort={isActive ? (dir === "asc" ? "ascending" : "descending") : "none"}
      title={title}
      style={style}
      className={`group/sort relative ${className}`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSort(toggleSort(sort, sortKey, defaultDir));
        }}
        data-testid={`sort-col-${sortKey}`}
        className={`inline-flex w-full min-w-0 items-center gap-1 select-none transition-colors cursor-pointer ${justifyCls} ${
          isActive ? "text-ink" : "hover:text-ink"
        } ${buttonClassName}`}
      >
        <span className="truncate">{label}</span>
        <Icon
          size={11}
          className={`shrink-0 transition-opacity ${
            isActive
              ? "text-brand opacity-100"
              : "opacity-0 group-hover/sort:opacity-55 focus-visible:opacity-55"
          }`}
        />
      </button>
      {children}
    </th>
  );
}
