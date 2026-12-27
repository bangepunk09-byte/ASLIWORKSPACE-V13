import { useMemo, useState } from "react";
import { Trash2, Users, Building2, FolderKanban } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { Avatar, SearchBar } from "../../components/common";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../components/ui/dialog";
import { AppSelect } from "../../components/ui/select";

const COLORS = ["#FF5364", "#FB923C", "#FACC15", "#4ADE80", "#60A5FA", "#A78BFA", "#F472B6", "#2DD4BF"];

function isGenericDeptName(dept) {
  const clean = String(dept || "").trim().toLowerCase();
  return !clean || ["semua divisi", "all", "kolaborasi"].includes(clean);
}

export default function BoardDialog({ board, onClose, onSaved }) {
  const { users, me, isAdmin, ws, t } = useApp();

  const depts = useMemo(() => {
    const raw = [
      ...(Array.isArray(ws?.divisions) ? ws.divisions : []),
      ...(Array.isArray(users) ? users.filter((u) => u && !u.is_bot).map((u) => u.department) : []),
      board?.department,
    ];
    const seen = new Set();
    const out = [];
    raw.forEach((d) => {
      const clean = String(d || "").trim();
      if (!clean || isGenericDeptName(clean)) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    });
    return out.sort((a, b) => a.localeCompare(b, "id"));
  }, [ws?.divisions, users, board?.department]);

  const isProtectedSales = Boolean(
    board?.is_protected || board?.id === "board_sales_pipeline" || board?.system_key === "sales_pipeline"
  );
  const isOfficialDiv = Boolean((board?.id && String(board.id).startsWith("brd_div_")) || isProtectedSales);

  const initialBoardType = useMemo(() => {
    if (isOfficialDiv) return "department";
    if (board?.id) {
      if (
        board.board_type === "department" ||
        (board.is_collaborative === false && !isGenericDeptName(board.department))
      ) {
        return "department";
      }
      return "collaborative";
    }
    if (board?.board_type === "department" || board?.is_collaborative === false) {
      return "department";
    }
    return "collaborative";
  }, [board, isOfficialDiv]);

  const defaultDivision = useMemo(() => {
    if (!isGenericDeptName(board?.department)) return String(board.department).trim();
    if (!isGenericDeptName(me?.department)) return String(me.department).trim();
    return depts[0] || "";
  }, [board?.department, me?.department, depts]);

  const initialBoardMembers = Array.isArray(board?.invited_member_ids) && board.invited_member_ids.length > 0
    ? board.invited_member_ids
    : Array.isArray(board?.allowed_member_ids) && board.allowed_member_ids.length > 0 && initialBoardType === "collaborative"
    ? board.allowed_member_ids
    : Array.isArray(board?.member_ids) && board.member_ids.length > 0 && initialBoardType === "collaborative"
    ? board.member_ids
    : (initialBoardType === "collaborative" && me?.user_id ? [me.user_id] : []);

  const [f, setF] = useState({
    name: board?.name || "",
    description: board?.description || "",
    color: board?.color || COLORS[4],
    board_type: initialBoardType,
    is_collaborative: initialBoardType !== "department",
    all_workspace_members: false,
    project_id: board?.project_id || "",
    department: initialBoardType === "department" ? defaultDivision : "Semua Divisi",
    member_ids: initialBoardMembers,
  });
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isDepartmentBoard = !isOfficialDiv && f.board_type === "department";

  const humanUsers = useMemo(
    () =>
      (users || []).filter(
        (u) =>
          u &&
          !u.is_bot &&
          u.role !== "assistant" &&
          u.user_id !== "user_circle_assistant" &&
          u.status !== "deleted"
      ),
    [users]
  );

  const activeDeptLower = String(f.department || "").trim().toLowerCase();
  const deptMembersCount = useMemo(() => {
    if (!isDepartmentBoard || isGenericDeptName(f.department)) return 0;
    return humanUsers.filter(
      (u) => String(u.department || "").trim().toLowerCase() === activeDeptLower
    ).length;
  }, [humanUsers, isDepartmentBoard, f.department, activeDeptLower]);

  const toggle = (id) =>
    setF((prev) => ({
      ...prev,
      member_ids: prev.member_ids.includes(id)
        ? prev.member_ids.filter((x) => x !== id)
        : [...prev.member_ids, id],
    }));

  const addDept = (d) =>
    setF((prev) => ({
      ...prev,
      member_ids: [
        ...new Set([
          ...prev.member_ids,
          ...humanUsers.filter((u) => u.department === d).map((u) => u.user_id),
        ]),
      ],
    }));

  const list = useMemo(() => {
    const ql = q.toLowerCase();
    return humanUsers.filter((u) => {
      if (isDepartmentBoard && !isGenericDeptName(f.department)) {
        if (String(u.department || "").trim().toLowerCase() === activeDeptLower) {
          return false;
        }
      }
      return (
        (u.name || "").toLowerCase().includes(ql) ||
        (u.department || "").toLowerCase().includes(ql)
      );
    });
  }, [humanUsers, q, isDepartmentBoard, f.department, activeDeptLower]);

  const canDeleteBoard = Boolean(
    board?.id && !isOfficialDiv && !isProtectedSales && (isAdmin || board.created_by === me?.user_id)
  );

  const switchBoardType = (nextType) => {
    if (isOfficialDiv || nextType === f.board_type) return;
    if (nextType === "department") {
      setF((prev) => ({
        ...prev,
        board_type: "department",
        is_collaborative: false,
        department: !isGenericDeptName(prev.department) ? prev.department : defaultDivision,
        member_ids: Array.isArray(board?.invited_member_ids) ? board.invited_member_ids : [],
      }));
    } else {
      setF((prev) => ({
        ...prev,
        board_type: "collaborative",
        is_collaborative: true,
        department: "Semua Divisi",
        member_ids:
          prev.member_ids.length > 0
            ? prev.member_ids
            : me?.user_id
            ? [me.user_id]
            : [],
      }));
    }
  };

  const save = async () => {
    if (!f.name.trim()) return;
    if (isDepartmentBoard && isGenericDeptName(f.department)) {
      toast.error(t("board_pick_division_err", "Pilih divisi untuk board divisi ini"));
      return;
    }
    setBusy(true);
    try {
      const payload = isOfficialDiv
        ? {
            name: f.name.trim(),
            description: f.description,
            color: f.color,
          }
        : isDepartmentBoard
        ? {
            name: f.name.trim(),
            description: f.description,
            color: f.color,
            board_type: "department",
            is_collaborative: false,
            all_workspace_members: false,
            department: String(f.department).trim(),
            invited_member_ids: f.member_ids,
            member_ids: f.member_ids,
          }
        : {
            ...f,
            name: f.name.trim(),
            board_type: "collaborative",
            is_collaborative: true,
            all_workspace_members: false,
            department: "Semua Divisi",
            project_id: f.project_id || null,
            invited_member_ids: f.member_ids,
          };
      const { data } = board?.id
        ? await api.patch(`/boards/${board.id}`, payload)
        : await api.post("/boards", payload);
      toast.success(
        isOfficialDiv
          ? "Nama & pengaturan board divisi berhasil disimpan"
          : isDepartmentBoard
          ? t("board_div_saved_toast", `Board divisi ${f.department} berhasil disimpan`)
          : t("board_saved_toast", "Board project kolaborasi berhasil disimpan")
      );
      onSaved(data);
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    }
    setBusy(false);
  };

  const del = async () => {
    if (!board?.id) return;
    setBusy(true);
    try {
      await api.delete(`/boards/${board.id}`);
      toast.success(t("board_deleted_toast", "Board berhasil dihapus"));
      onSaved(null);
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto rounded-3xl bg-surface" data-testid="board-dialog">
        <DialogHeader>
          <DialogTitle>
            {isOfficialDiv
              ? "Edit Nama & Pengaturan Board Divisi"
              : board?.id
              ? t("board_dialog_edit_title", "Edit Nama & Pengaturan Board")
              : t("board_dialog_new_title", "Buat Board Baru")}
          </DialogTitle>
          <p className="text-xs text-sub flex items-center gap-1.5 pt-0.5">
            {isOfficialDiv || isDepartmentBoard ? (
              <Building2 size={13} className="text-brand shrink-0" />
            ) : (
              <FolderKanban size={13} className="text-brand shrink-0" />
            )}
            <span>
              {isOfficialDiv
                ? `Board utama divisi ${board.department || ""} — ubah nama tampilan, deskripsi, atau warna tema board.`
                : isDepartmentBoard
                ? "Board khusus divisi tertentu — seluruh anggota divisi otomatis tergabung dan tidak masuk daftar Project."
                : "Board kolaborasi lintas divisi & otomatis masuk ke daftar Project."}
            </span>
          </p>
        </DialogHeader>

        <div className="space-y-3">
          {!isOfficialDiv && (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-sub">
                {t("board_type_label", "Tipe Board *")}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => switchBoardType("department")}
                  className={`flex items-start gap-2.5 rounded-2xl border p-2.5 text-left transition-colors cursor-pointer ${
                    isDepartmentBoard
                      ? "border-brand bg-brand/8 text-ink"
                      : "border-border bg-surface2/60 text-sub hover:bg-surface2 hover:text-ink"
                  }`}
                  data-testid="board-type-department"
                >
                  <Building2 size={16} className={`mt-0.5 shrink-0 ${isDepartmentBoard ? "text-brand" : "text-sub"}`} />
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-ink">
                      {t("board_type_div_title", "Board Divisi")}
                    </span>
                    <span className="block text-[11px] leading-snug text-sub mt-0.5">
                      Khusus 1 divisi (bisa multi-board)
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => switchBoardType("collaborative")}
                  className={`flex items-start gap-2.5 rounded-2xl border p-2.5 text-left transition-colors cursor-pointer ${
                    !isDepartmentBoard
                      ? "border-brand bg-brand/8 text-ink"
                      : "border-border bg-surface2/60 text-sub hover:bg-surface2 hover:text-ink"
                  }`}
                  data-testid="board-type-collaborative"
                >
                  <FolderKanban size={16} className={`mt-0.5 shrink-0 ${!isDepartmentBoard ? "text-brand" : "text-sub"}`} />
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-ink">
                      {t("board_type_collab_title", "Kolaborasi / Project")}
                    </span>
                    <span className="block text-[11px] leading-snug text-sub mt-0.5">
                      Lintas divisi &amp; masuk menu Project
                    </span>
                  </span>
                </button>
              </div>
            </div>
          )}

          {isDepartmentBoard && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-sub">
                {t("board_division_select_label", "Pilih Divisi *")}
              </label>
              <AppSelect
                value={f.department || ""}
                onValueChange={(val) => setF((prev) => ({ ...prev, department: val }))}
                options={depts.map((d) => ({ value: d, label: d }))}
                placeholder={t("board_division_select_ph", "Pilih divisi...")}
                className="w-full"
                data-testid="board-division-select"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">
              {isDepartmentBoard
                ? t("board_div_name_label", "Nama Board Divisi *")
                : t("board_name_label", "Nama Board / Project *")}
            </label>
            <input
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder={
                isDepartmentBoard
                  ? t("board_name_div_ph", "mis. Marketing - Konten Sosmed, IT - Infra")
                  : t("board_name_collab_ph", "mis. Kolaborasi Launch Produk, Campaign Q4")
              }
              autoFocus={Boolean(board?.id)}
              className="h-11 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink placeholder:text-sub outline-none focus:border-brand"
              data-testid="board-name-input"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-sub">{t("board_desc_label", "Deskripsi")}</label>
            <input
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
              placeholder={
                isDepartmentBoard
                  ? t("board_desc_div_ph", "Fokus pekerjaan atau sub-tim pada board divisi ini")
                  : t("board_desc_ph", "Tujuan atau fokus pekerjaan board kolaborasi ini")
              }
              className="h-10 w-full rounded-xl border border-border bg-surface2 px-3 text-sm text-ink placeholder:text-sub outline-none focus:border-brand"
              data-testid="board-description-input"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-sub">{t("board_theme_color_label", "Warna Tema Board")}</label>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setF({ ...f, color: c })}
                  className={`h-7 w-7 rounded-full transition-transform hover:scale-110 ${
                    f.color === c ? "ring-2 ring-offset-2 ring-brand" : ""
                  }`}
                  style={{ background: c }}
                  aria-label={`${t("board_color_aria_prefix", "Warna")} ${c}`}
                  data-testid={`board-color-${c.slice(1)}`}
                />
              ))}
            </div>
          </div>

          {!isOfficialDiv && (
            <div className="rounded-xl border border-border bg-surface2/60 p-3 text-xs">
              {isDepartmentBoard ? (
                <>
                  <p className="font-semibold text-ink">
                    Akses Otomatis Divisi {f.department || "Terpilih"} ({deptMembersCount} anggota)
                  </p>
                  <p className="text-sub text-[11px] mt-0.5 leading-relaxed">
                    Semua anggota divisi {f.department || "terkait"} otomatis dapat mengakses dan ditugaskan di board ini. Opsional: undang rekan lintas divisi sebagai tamu di bawah.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-ink">Akses Requestor &amp; Assignee Terbatas ke Board</p>
                  <p className="text-sub text-[11px] mt-0.5 leading-relaxed">
                    Hanya anggota dalam 1 grup yang terhubung atau orang yang Anda pilih (invite) di bawah yang dapat dipilih sebagai Requestor dan Assignee di board ini.
                  </p>
                </>
              )}
            </div>
          )}

          {!isOfficialDiv && (
            <div className="pt-2 border-t border-border">
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-sm font-semibold flex items-center gap-1.5 text-ink">
                  <Users size={14} className="text-brand" />
                  {isDepartmentBoard
                    ? `${t("board_guest_members_hdr", "Anggota Tambahan / Tamu")} (${f.member_ids.length})`
                    : `${t("board_collab_members_hdr", "Anggota Kolaborasi")} (${f.member_ids.length})`}
                </p>
                <span className="text-[11px] text-sub font-medium">
                  {isDepartmentBoard
                    ? t("board_guest_optional_short", "Opsional (luar divisi)")
                    : t("board_cross_div_short", "Lintas divisi")}
                </span>
              </div>

              {!isDepartmentBoard && depts.length > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-sub">{t("board_add_div_label", "Tambah divisi:")}</span>
                  {depts.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => addDept(d)}
                      className="rounded-full border border-border bg-surface2 px-2.5 py-0.5 text-xs font-medium text-ink hover:bg-surface hover:border-brand transition-colors cursor-pointer"
                      data-testid={`board-add-dept-${d.replace(/\s/g, "-")}`}
                    >
                      + {d}
                    </button>
                  ))}
                </div>
              )}

              <SearchBar
                value={q}
                onChange={setQ}
                variant="subtle"
                placeholder={
                  isDepartmentBoard
                    ? t("board_search_guest_ph", "Cari anggota luar divisi (opsional)...")
                    : t("board_search_member_ph", "Cari employee lintas divisi...")
                }
                data-testid="board-member-search"
              />

              <div className="mt-2 max-h-44 space-y-1 overflow-y-auto pr-1">
                {list.map((u) => {
                  const isSelected = f.member_ids.includes(u.user_id);
                  return (
                    <label
                      key={u.user_id}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-xl p-2 transition-colors ${
                        isSelected ? "bg-brand/5 border border-brand/20" : "hover:bg-surface2"
                      }`}
                      data-testid={`board-member-${u.user_id}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggle(u.user_id)}
                        className="h-4 w-4 accent-brand rounded"
                      />
                      <Avatar user={u} size={28} showStatus={false} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-ink">{u.name}</span>
                        <span className="block truncate text-[11px] text-sub">{u.job_title}</span>
                      </span>
                      <span className="rounded-md bg-surface2 px-1.5 py-0.5 text-[10px] font-bold text-sub">
                        {u.department || t("board_general_dept", "Umum")}
                      </span>
                    </label>
                  );
                })}
                {list.length === 0 && (
                  <p className="py-3 text-center text-xs text-sub">
                    {isDepartmentBoard
                      ? "Tidak ada anggota luar divisi lain yang sesuai."
                      : "Tidak ada anggota yang sesuai."}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 pt-4 border-t border-border">
          {canDeleteBoard ? (
            confirmDelete ? (
              <div className="flex items-center gap-1.5 bg-[#FF5364]/10 p-1 rounded-full">
                <span className="text-xs text-[#FF5364] font-bold px-2">{t("board_delete_confirm_q", "Yakin hapus?")}</span>
                <button
                  type="button"
                  onClick={del}
                  disabled={busy}
                  className="btn-accent h-8 rounded-full bg-[#FF5364] px-3 text-xs font-semibold text-white hover:bg-[#e64454] disabled:opacity-50 cursor-pointer"
                  data-testid="board-delete-confirm"
                >
                  {t("board_delete_confirm_yes", "Ya")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="btn-ghost h-8 rounded-full border bg-surface px-3 text-xs font-semibold hover:bg-surface2 cursor-pointer"
                >
                  {t("board_delete_confirm_cancel", "Batal")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={busy}
                className="btn-ghost flex h-11 items-center gap-1.5 rounded-full border border-[#FF5364]/35 px-4 text-xs font-semibold text-[#FF5364] hover:bg-[#FF5364]/10 disabled:opacity-50 cursor-pointer"
                data-testid="board-delete-btn"
              >
                <Trash2 size={14} /> {t("board_delete_btn", "Hapus")}
              </button>
            )
          ) : isProtectedSales ? (
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
              Board bawaan Sales Pipeline
            </span>
          ) : <div />}
          <button
            type="button"
            onClick={save}
            disabled={busy || !f.name.trim() || (isDepartmentBoard && isGenericDeptName(f.department))}
            className="btn-accent h-11 flex-1 rounded-full font-semibold text-sm disabled:opacity-50"
            data-testid="board-save-btn"
          >
            {busy ? t("board_saving_btn", "Menyimpan...") : t("board_save_btn", "Simpan Board")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
