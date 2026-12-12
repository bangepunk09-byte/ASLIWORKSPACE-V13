import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Plus,
} from "lucide-react";
import { AppSelect } from "../../components/ui/select";
import {
  CALENDAR_HOURS,
  LOCKING_STAGE_SET,
  STAGE_MAP,
  checkTimeOverlap,
  computeEndTime,
  parseTimeToMinutes,
  toIsoDateStr,
} from "./bookingAssets";

const DAY_NAMES_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function getStageBlockStyle(stage) {
  switch (stage) {
    case "hold_slot":
      return {
        bg: "bg-amber-500 text-white",
        soft: "bg-amber-100 dark:bg-amber-950/80 text-amber-950 dark:text-amber-100 border-amber-400 dark:border-amber-600",
        label: "Hold",
      };
    case "dp_verified":
      return {
        bg: "bg-emerald-600 text-white",
        soft: "bg-emerald-100 dark:bg-emerald-950/80 text-emerald-950 dark:text-emerald-100 border-emerald-500 dark:border-emerald-600",
        label: "Booked (DP)",
      };
    case "paid":
    case "completed":
      return {
        bg: "bg-teal-600 text-white",
        soft: "bg-teal-100 dark:bg-teal-950/80 text-teal-950 dark:text-teal-100 border-teal-500 dark:border-teal-600",
        label: stage === "completed" ? "Selesai" : "Lunas",
      };
    default:
      return {
        bg: "bg-indigo-600 text-white",
        soft: "bg-indigo-100 dark:bg-indigo-950/80 text-indigo-950 dark:text-indigo-100 border-indigo-400 dark:border-indigo-600",
        label: STAGE_MAP[stage]?.shortLabel || "Lead",
      };
  }
}

function addDays(dateObj, delta) {
  const next = new Date(dateObj);
  next.setDate(next.getDate() + delta);
  return next;
}

function getWeekStart(dateObj) {
  const d = new Date(dateObj);
  const day = d.getDay(); // 0=Sun
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  d.setDate(d.getDate() + diff);
  return d;
}

export default function BookingCalendarView({
  outlet,
  bookings = [],
  onSelectBooking,
  onCreateFromSlot,
}) {
  const [viewMode, setViewMode] = useState("day"); // "day" | "week" | "month"
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [roomFilter, setRoomFilter] = useState("all");
  const [showLeadsToo, setShowLeadsToo] = useState(true);

  const rooms = useMemo(
    () => (outlet?.rooms || []).filter((r) => r && r.active !== false),
    [outlet]
  );

  const visibleRooms = useMemo(
    () => (roomFilter === "all" ? rooms : rooms.filter((r) => r.id === roomFilter)),
    [rooms, roomFilter]
  );

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (!b || b.deleted || b.stage === "cancelled") return false;
      if (outlet && b.outlet_id !== outlet.id) return false;
      if (roomFilter !== "all" && b.room_id !== roomFilter) return false;
      if (!b.event_date) return false;
      if (!showLeadsToo && !LOCKING_STAGE_SET.has(b.stage)) return false;
      return true;
    });
  }, [bookings, outlet, roomFilter, showLeadsToo]);

  const cursorIso = toIsoDateStr(cursorDate);
  const todayIso = toIsoDateStr(new Date());

  const handleNavigate = (dir) => {
    setCursorDate((prev) => {
      const next = new Date(prev);
      if (viewMode === "day") next.setDate(next.getDate() + dir);
      else if (viewMode === "week") next.setDate(next.getDate() + dir * 7);
      else next.setMonth(next.getMonth() + dir);
      return next;
    });
  };

  const headerDateLabel = useMemo(() => {
    if (viewMode === "day") {
      return cursorDate.toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    }
    if (viewMode === "week") {
      const ws = getWeekStart(cursorDate);
      const we = addDays(ws, 6);
      return `${ws.toLocaleDateString("id-ID", { day: "numeric", month: "short" })} – ${we.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`;
    }
    return cursorDate.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  }, [cursorDate, viewMode]);

  // Single-pass index of filteredBookings keyed by ISO date, pre-sorted by start_time once
  const bookingsByDate = useMemo(() => {
    const map = new Map();
    for (let i = 0; i < filteredBookings.length; i += 1) {
      const b = filteredBookings[i];
      if (!b?.event_date) continue;
      let list = map.get(b.event_date);
      if (!list) {
        list = [];
        map.set(b.event_date, list);
      }
      list.push(b);
    }
    for (const list of map.values()) {
      if (list.length > 1) {
        list.sort((a, b) => String(a.start_time || "").localeCompare(String(b.start_time || "")));
      }
    }
    return map;
  }, [filteredBookings]);

  // Day view bookings grouped by room_id in O(K)
  const dayBookingsByRoom = useMemo(() => {
    const dayList = bookingsByDate.get(cursorIso) || [];
    const map = new Map();
    for (let i = 0; i < dayList.length; i += 1) {
      const b = dayList[i];
      if (!b?.room_id) continue;
      let list = map.get(b.room_id);
      if (!list) {
        list = [];
        map.set(b.room_id, list);
      }
      list.push(b);
    }
    return map;
  }, [bookingsByDate, cursorIso]);

  // Week days (Mon..Sun) with precomputed ISO strings
  const weekDays = useMemo(() => {
    const start = getWeekStart(cursorDate);
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(start, i);
      return { date, iso: toIsoDateStr(date) };
    });
  }, [cursorDate]);

  // Month grid cells (6 rows x 7 cols starting Monday)
  const monthCells = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const firstWeekday = (firstOfMonth.getDay() + 6) % 7; // Mon=0..Sun=6
    const gridStart = addDays(firstOfMonth, -firstWeekday);
    return Array.from({ length: 42 }, (_, i) => {
      const dt = addDays(gridStart, i);
      return {
        date: dt,
        iso: toIsoDateStr(dt),
        inCurrentMonth: dt.getMonth() === month,
      };
    });
  }, [cursorDate]);

  const HOUR_ROW_HEIGHT = 56;
  const DAY_START_MIN = 8 * 60;

  const computeBlockGeometry = (booking) => {
    const sMin = parseTimeToMinutes(booking.start_time) ?? 10 * 60;
    const eStr = computeEndTime(booking.start_time, booking.duration_label, booking.end_time);
    const eMin = parseTimeToMinutes(eStr) ?? sMin + 120;
    const clampedStart = Math.max(DAY_START_MIN, sMin);
    const clampedEnd = Math.min(24 * 60, Math.max(clampedStart + 45, eMin));
    const topPx = ((clampedStart - DAY_START_MIN) / 60) * HOUR_ROW_HEIGHT;
    const heightPx = Math.max(38, ((clampedEnd - clampedStart) / 60) * HOUR_ROW_HEIGHT - 4);
    return { topPx, heightPx, endStr: eStr };
  };

  return (
    <div className="space-y-4">
      {/* Calendar Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-border bg-surface2 p-1">
            {[
              { id: "day", label: "Harian (Ruangan)" },
              { id: "week", label: "Mingguan" },
              { id: "month", label: "Bulanan" },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setViewMode(m.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === m.id
                    ? "bg-surface text-ink shadow-sm"
                    : "text-sub hover:text-ink"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleNavigate(-1)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink hover:bg-surface2"
              title="Sebelumnya"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="h-9 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface2 whitespace-nowrap"
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(1)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink hover:bg-surface2"
              title="Berikutnya"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <h2 className="ml-1 text-sm font-bold text-ink sm:text-base">{headerDateLabel}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <AppSelect
            value={roomFilter}
            onValueChange={setRoomFilter}
            options={[
              { value: "all", label: `Semua Ruangan (${rooms.length})` },
              ...rooms.map((r) => ({
                value: r.id,
                label: r.name,
                color: r.color || "#6366F1",
              })),
            ]}
            className="h-9 w-48"
          />

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-sub">
            <input
              type="checkbox"
              checked={showLeadsToo}
              onChange={(e) => setShowLeadsToo(e.target.checked)}
              className="h-3.5 w-3.5 accent-brand"
            />
            <span className="whitespace-nowrap">Tampilkan Lead/Follow Up</span>
          </label>
        </div>
      </div>

      {/* Helper banner & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-sub">
        <p className="inline-flex items-center gap-1.5 font-medium text-ink">
          <Plus size={14} className="text-brand" />
          Klik langsung area jam kosong di kalender untuk menjadwalkan booking baru (ruangan, tanggal & jam otomatis terisi).
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
            Hold Slot (Terkunci)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
            Booked / DP Terverifikasi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-teal-600" />
            Lunas / Selesai
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-indigo-600" />
            Lead / Follow Up (Belum Kunci)
          </span>
        </div>
      </div>

      {/* DAY VIEW: Room Columns x Hourly Slots */}
      {viewMode === "day" && (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <div className="min-w-[680px]">
            {/* Room Header Row */}
            <div
              className="grid border-b border-border bg-surface2"
              style={{
                gridTemplateColumns: `76px repeat(${Math.max(1, visibleRooms.length)}, minmax(200px, 1fr))`,
              }}
            >
              <div className="flex items-center justify-center border-r border-border px-2 py-3 text-[11px] font-semibold text-sub">
                WIB
              </div>
              {visibleRooms.map((room) => {
                const roomCount = (dayBookingsByRoom.get(room.id) || []).length;
                return (
                  <div
                    key={room.id}
                    className="flex items-center justify-between gap-2 border-r border-border px-4 py-3 last:border-r-0"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: room.color || "#6366F1" }}
                        />
                        <p className="truncate text-sm font-bold text-ink">{room.name}</p>
                      </div>
                      <p className="mt-0.5 text-[11px] text-sub">
                        {room.capacity_label || `up to ${room.max_pax} pax`}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-sub tabular-nums whitespace-nowrap">
                      {roomCount} jadwal
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Time Grid Body */}
            <div
              className="relative grid"
              style={{
                gridTemplateColumns: `76px repeat(${Math.max(1, visibleRooms.length)}, minmax(200px, 1fr))`,
              }}
            >
              {/* Time labels column */}
              <div className="border-r border-border bg-surface">
                {CALENDAR_HOURS.map((hr) => (
                  <div
                    key={hr}
                    style={{ height: HOUR_ROW_HEIGHT }}
                    className="flex items-start justify-center border-b border-border/60 pt-1.5 font-mono text-[11px] font-semibold text-sub tabular-nums"
                  >
                    {hr}
                  </div>
                ))}
              </div>

              {/* Room Columns */}
              {visibleRooms.map((room) => {
                const roomEvents = dayBookingsByRoom.get(room.id) || [];
                return (
                  <div key={room.id} className="relative border-r border-border last:border-r-0">
                    {/* Clickable empty hour slots */}
                    {CALENDAR_HOURS.map((hr) => {
                      const nextHr = `${String(Number(hr.slice(0, 2)) + 1).padStart(2, "0")}:00`;
                      const isLocked = roomEvents.some(
                        (ev) =>
                          LOCKING_STAGE_SET.has(ev.stage) &&
                          checkTimeOverlap(
                            hr,
                            nextHr,
                            ev.start_time,
                            computeEndTime(ev.start_time, ev.duration_label, ev.end_time)
                          )
                      );
                      return (
                        <button
                          key={hr}
                          type="button"
                          disabled={isLocked}
                          onClick={() =>
                            onCreateFromSlot?.({
                              outlet_id: outlet?.id,
                              room_id: room.id,
                              event_date: cursorIso,
                              start_time: hr,
                            })
                          }
                          style={{ height: HOUR_ROW_HEIGHT }}
                          className={`group flex w-full items-center justify-center border-b border-border/60 px-2 text-left transition-colors ${
                            isLocked
                              ? "cursor-not-allowed bg-surface2/40"
                              : "cursor-pointer hover:bg-brand/5"
                          }`}
                        >
                          {!isLocked && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand opacity-0 transition-opacity group-hover:opacity-100">
                              <Plus size={12} />
                              Jadwalkan {hr}
                            </span>
                          )}
                        </button>
                      );
                    })}

                    {/* Positioned Booking Blocks */}
                    {roomEvents.map((ev) => {
                      const { topPx, heightPx, endStr } = computeBlockGeometry(ev);
                      const st = getStageBlockStyle(ev.stage);
                      const isLocked = LOCKING_STAGE_SET.has(ev.stage);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBooking?.(ev);
                          }}
                          style={{ top: topPx + 2, height: heightPx }}
                          className={`absolute inset-x-1.5 z-10 flex flex-col justify-between overflow-hidden rounded-xl border p-2.5 text-left shadow-sm transition-transform hover:scale-[1.01] ${st.soft}`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="truncate text-xs font-bold">{ev.full_name}</span>
                              {isLocked && <Lock size={11} className="shrink-0 opacity-75" />}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] opacity-85 tabular-nums">
                              {ev.start_time}–{endStr} · {st.label}
                            </p>
                          </div>
                          {heightPx >= 64 && (
                            <p className="truncate text-[10px] opacity-75">
                              {ev.organization_name || ev.event_description || ev.booking_code}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* WEEK VIEW: 7 Days x Hourly Slots */}
      {viewMode === "week" && (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <div className="min-w-[820px]">
            <div
              className="grid border-b border-border bg-surface2"
              style={{ gridTemplateColumns: "68px repeat(7, minmax(110px, 1fr))" }}
            >
              <div className="flex items-center justify-center border-r border-border py-3 text-[11px] font-semibold text-sub">
                WIB
              </div>
              {weekDays.map(({ date: dt, iso }) => {
                const isToday = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      setCursorDate(dt);
                      setViewMode("day");
                    }}
                    className={`border-r border-border px-2 py-2.5 text-center transition-colors last:border-r-0 hover:bg-surface ${
                      isToday ? "bg-brand/10" : ""
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-sub">{DAY_NAMES_ID[dt.getDay()]}</p>
                    <p
                      className={`mt-0.5 text-sm font-bold tabular-nums ${
                        isToday ? "text-brand" : "text-ink"
                      }`}
                    >
                      {dt.getDate()} {dt.toLocaleDateString("id-ID", { month: "short" })}
                    </p>
                  </button>
                );
              })}
            </div>

            <div
              className="relative grid"
              style={{ gridTemplateColumns: "68px repeat(7, minmax(110px, 1fr))" }}
            >
              <div className="border-r border-border">
                {CALENDAR_HOURS.map((hr) => (
                  <div
                    key={hr}
                    style={{ height: HOUR_ROW_HEIGHT }}
                    className="flex items-start justify-center border-b border-border/60 pt-1.5 font-mono text-[11px] font-semibold text-sub tabular-nums"
                  >
                    {hr}
                  </div>
                ))}
              </div>

              {weekDays.map(({ iso }) => {
                const dayEvs = bookingsByDate.get(iso) || [];
                return (
                  <div key={iso} className="relative border-r border-border last:border-r-0">
                    {CALENDAR_HOURS.map((hr) => (
                      <button
                        key={hr}
                        type="button"
                        onClick={() =>
                          onCreateFromSlot?.({
                            outlet_id: outlet?.id,
                            room_id: roomFilter !== "all" ? roomFilter : rooms[0]?.id,
                            event_date: iso,
                            start_time: hr,
                          })
                        }
                        style={{ height: HOUR_ROW_HEIGHT }}
                        className="group flex w-full items-center justify-center border-b border-border/60 hover:bg-brand/5"
                      >
                        <span className="text-[10px] font-semibold text-brand opacity-0 group-hover:opacity-100">
                          + {hr}
                        </span>
                      </button>
                    ))}
                    {dayEvs.map((ev, idx) => {
                      const { topPx, heightPx, endStr } = computeBlockGeometry(ev);
                      const st = getStageBlockStyle(ev.stage);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBooking?.(ev);
                          }}
                          style={{
                            top: topPx + 2,
                            height: heightPx,
                            left: `${4 + (idx % 2) * 3}px`,
                            right: "4px",
                          }}
                          className={`absolute z-10 overflow-hidden rounded-lg border px-2 py-1.5 text-left shadow-sm ${st.soft}`}
                        >
                          <p className="truncate text-[11px] font-bold">{ev.full_name}</p>
                          <p className="truncate text-[10px] opacity-85 tabular-nums">
                            {ev.start_time}–{endStr} · {ev.room_name}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MONTH VIEW */}
      {viewMode === "month" && (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="grid grid-cols-7 border-b border-border bg-surface2 text-center text-xs font-bold text-sub">
            {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => (
              <div key={d} className="border-r border-border py-2.5 last:border-r-0">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map((cell) => {
              const cellEvents = bookingsByDate.get(cell.iso) || [];
              const isToday = cell.iso === todayIso;
              return (
                <div
                  key={cell.iso}
                  onClick={() =>
                    onCreateFromSlot?.({
                      outlet_id: outlet?.id,
                      room_id: roomFilter !== "all" ? roomFilter : rooms[0]?.id,
                      event_date: cell.iso,
                      start_time: "10:00",
                    })
                  }
                  className={`group min-h-[112px] cursor-pointer border-b border-r border-border p-2 transition-colors hover:bg-surface2/60 ${
                    !cell.inCurrentMonth ? "bg-surface2/40 opacity-60" : "bg-surface"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                        isToday ? "bg-brand text-white" : "text-ink"
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCursorDate(cell.date);
                        setViewMode("day");
                      }}
                      className="text-[10px] font-semibold text-sub opacity-0 hover:text-brand group-hover:opacity-100"
                    >
                      Lihat jam
                    </button>
                  </div>
                  <div className="mt-1.5 space-y-1">
                    {cellEvents.slice(0, 3).map((ev) => {
                      const st = getStageBlockStyle(ev.stage);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectBooking?.(ev);
                          }}
                          className={`block w-full truncate rounded-md border px-1.5 py-0.5 text-left text-[10px] font-semibold ${st.soft}`}
                        >
                          <span className="font-mono tabular-nums">{ev.start_time}</span> {ev.full_name}
                        </button>
                      );
                    })}
                    {cellEvents.length > 3 && (
                      <p className="px-1 text-[10px] font-semibold text-sub">
                        +{cellEvents.length - 3} jadwal lagi
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
