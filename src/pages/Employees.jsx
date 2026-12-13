import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Users, MessageCircle, MapPin, Briefcase, Mail } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "../context/AppContext";
import { api, errMsg } from "../lib/api";
import { upsertConversationInCache } from "../lib/workspaceCaches";
import { useSmoothExpandWidth } from "../lib/useSmoothExpandWidth";
import { Avatar, PageHeader, Empty, ExpandWidthButton, SearchBar, getAvailabilityStatusMeta, VerifiedBadge } from "../components/common";

export function EmployeesPanel({ embedded = false }) {
  const { me, users, online, t } = useApp();
  const { containerRef, wideLayout, toggleWideLayout } = useSmoothExpandWidth("circle_employees_wide_layout");
  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q);
  const [sel, setSel] = useState([]);
  const [visibleLimit, setVisibleLimit] = useState(48);
  const dmBusyRef = useRef(false);
  const navigate = useNavigate();

  const humanUsers = useMemo(
    () =>
      users
        .filter((u) => !u.is_bot && u.role !== "assistant" && u.user_id !== "user_circle_assistant")
        .sort((a, b) =>
          String(a?.name || a?.email || "")
            .trim()
            .localeCompare(String(b?.name || b?.email || "").trim(), "id", { sensitivity: "base" })
        ),
    [users]
  );
  const fallbackDeptLabel = t("employee_division_other", "Lainnya");
  const divisionCounts = useMemo(() => {
    const map = new Map();
    for (const u of humanUsers) {
      const dept = u.department || fallbackDeptLabel;
      map.set(dept, (map.get(dept) || 0) + 1);
    }
    return map;
  }, [humanUsers, fallbackDeptLabel]);

  const divisions = useMemo(
    () => Array.from(divisionCounts.keys()).sort(),
    [divisionCounts]
  );

  const list = useMemo(() => {
    const qNorm = deferredQ.trim().toLowerCase();
    return humanUsers.filter(
      (u) =>
        (!sel.length || sel.includes(u.department || fallbackDeptLabel)) &&
        (!qNorm ||
          `${u.name} ${u.job_title || ""} ${u.email || ""} ${u.department || ""}`
            .toLowerCase()
            .includes(qNorm))
    );
  }, [humanUsers, sel, deferredQ, fallbackDeptLabel]);

  useEffect(() => {
    setVisibleLimit(48);
  }, [sel, deferredQ]);

  const visibleList = useMemo(
    () => (list.length > visibleLimit ? list.slice(0, visibleLimit) : list),
    [list, visibleLimit]
  );

  const toggle = (d) => setSel(sel.includes(d) ? sel.filter((x) => x !== d) : [...sel, d]);
  const dm = async (uid) => {
    if (dmBusyRef.current) return;
    dmBusyRef.current = true;
    try {
      const { data } = await api.post("/conversations/dm", { user_id: uid });
      if (data?.id) {
        upsertConversationInCache(data, me?.user_id);
        navigate(`/messages/${data.id}`);
      }
    } catch (e) {
      toast.error(errMsg(e, t("employee_err_dm", "Gagal membuka obrolan")));
    } finally {
      dmBusyRef.current = false;
    }
  };
  const chip = (on) =>
    `h-9 sm:h-10 whitespace-nowrap rounded-full px-3.5 sm:px-4 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
      on ? "bg-brand text-white shadow-xs" : "border bg-surface text-sub hover:text-ink"
    }`;

  const content = (
    <>
      {!embedded && (
        <PageHeader
          icon={Users}
          title={t("employee_title", "Employee")}
          subtitle={`${list.length}/${humanUsers.length} · ${t("employee_subtitle", "Daftar seluruh anggota tim aktif di workspace.")}`}
          actions={<ExpandWidthButton wideLayout={wideLayout} onToggle={toggleWideLayout} />}
        />
      )}

      <div className="mb-5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between" data-testid="division-tabs">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 scroll-thin">
          <button onClick={() => setSel([])} className={chip(!sel.length)} data-testid="division-tab-all">
            {t("employee_all_btn", "Semua")}
          </button>
          {divisions.map((d) => (
            <button
              key={d}
              onClick={() => toggle(d)}
              className={chip(sel.includes(d))}
              data-testid={`division-tab-${d.replace(/\s/g, "-")}`}
            >
              {d}{" "}
              <span className="opacity-70 tabular-nums">
                {divisionCounts.get(d) || 0}
              </span>
            </button>
          ))}
        </div>
        <SearchBar
          size="md"
          value={q}
          onChange={setQ}
          placeholder={t("employee_search_placeholder", "Cari nama atau jabatan…")}
          className="sm:w-64 shrink-0"
          data-testid="employee-search-input"
        />
      </div>

      {!list.length ? (
        <Empty icon={Users} title={t("employee_empty_title", "Tidak ada employee")} text={t("employee_empty_desc", "Coba ubah kata kunci pencarian atau filter divisi.")} />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 min-w-0">
          {visibleList.map((u) => (
            <div key={u.user_id} className="card cv-auto flex min-w-0 w-full flex-col justify-between overflow-hidden p-4 sm:p-5" data-testid={`employee-card-${u.user_id}`}>
              <div>
                <button
                  onClick={() => navigate(`/people/${u.user_id}`)}
                  className="flex w-full items-center gap-3 text-left"
                >
                  <Avatar user={u} size={52} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 truncate font-bold text-ink leading-snug py-0.5">
                      <span className="truncate">
                        {u.name}
                        {u.nickname && <span className="font-medium text-sub"> ({u.nickname})</span>}
                      </span>
                      <VerifiedBadge user={u} size={14} />
                    </p>
                    <p className="truncate text-sm text-sub leading-snug">{u.job_title || "—"}</p>
                    {u.email && (
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-sub">
                        <Mail size={11} className="shrink-0" />
                        <span className="truncate">{u.email}</span>
                      </p>
                    )}
                  </div>
                </button>

                <div className="mt-4 flex flex-wrap gap-1.5 text-xs">
                  {u.department && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-soft-blue px-2.5 py-1 font-medium">
                      <Briefcase size={11} />
                      {u.department}
                    </span>
                  )}
                  {u.company && (
                    <span
                      className="rounded-full bg-soft-purple px-2.5 py-1 font-medium"
                      data-testid={`employee-company-${u.user_id}`}
                    >
                      {u.company}
                    </span>
                  )}
                  {(u.office || u.city) && (
                    <span className="flex items-center gap-1 rounded-full bg-surface2 px-2.5 py-1 text-sub">
                      <MapPin size={11} />
                      {u.office || u.city}
                      {u.work_mode ? ` · ${u.work_mode}` : ""}
                    </span>
                  )}
                  {(() => {
                    const statusMeta = getAvailabilityStatusMeta(u.availability_status);
                    const isOnline = online.has(u.user_id) || u.online;
                    if (statusMeta.value !== "online") {
                      return (
                        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${statusMeta.badgeClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                          {statusMeta.label}
                        </span>
                      );
                    }
                    return (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                          isOnline
                            ? "bg-soft-green text-emerald-700 dark:text-emerald-300"
                            : "bg-surface2 text-sub"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${isOnline ? "bg-emerald-500" : "bg-slate-400"}`} />
                        {isOnline ? t("employee_status_online", "Online") : t("employee_status_offline", "Offline")}
                      </span>
                    );
                  })()}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  onClick={() => dm(u.user_id)}
                  className="btn-ghost flex h-10 items-center justify-center gap-1.5 border text-sm font-semibold"
                  data-testid={`message-employee-${u.user_id}`}
                >
                  <MessageCircle size={14} />
                  {t("employee_msg_btn", "Pesan")}
                </button>
                <button
                  onClick={() => navigate(`/people/${u.user_id}`)}
                  className="btn-accent h-10 text-sm font-semibold"
                  data-testid={`view-profile-${u.user_id}`}
                >
                  {t("employee_profile_btn", "Profil")}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {list.length > visibleList.length && (
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleLimit((n) => n + 48)}
            className="rounded-full border border-border bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface2 cursor-pointer"
            data-testid="employees-load-more-btn"
          >
            Tampilkan +{Math.min(48, list.length - visibleList.length)} employee lainnya ({list.length - visibleList.length} tersisa)
          </button>
        </div>
      )}
    </>
  );

  if (embedded) {
    return <div data-testid="employee-page">{content}</div>;
  }

  return (
    <div
      ref={containerRef}
      data-wide={wideLayout ? "true" : "false"}
      className="expandable-page-container mx-auto w-full min-w-0 overflow-x-clip px-3.5 py-4 sm:px-6 sm:py-6 lg:px-10 lg:py-10 animate-crossfade"
      data-testid="employee-page"
    >
      {content}
    </div>
  );
}

export default function Employees() {
  return <EmployeesPanel embedded={false} />;
}
