import {
  Home,
  MessageCircle,
  Hash,
  Network,
  CheckSquare,
  FolderKanban,
  Settings,
  Newspaper,
  CalendarDays,
  HardDrive,
  ShoppingBag,
  Archive,
  UserCheck,
  TrendingUp,
  Megaphone,
  FolderArchive,
  Gamepad2,
  Palette,
} from "lucide-react";

export const DEFAULT_SIDEBAR_NAV = [
  // Standalone top (always visible, never collapsed)
  { to: "/", icon: Home, label: "Dashboard", id: "home", group: "main" },
  { to: "/beranda", icon: Newspaper, label: "Beranda", id: "beranda", group: "main" },
  { to: "/messages", icon: MessageCircle, label: "Pesan", id: "messages", group: "main" },
  { to: "/sales", icon: TrendingUp, label: "Sales Pipeline", id: "sales", group: "org", requiresSalesAccess: true },

  // Kerja & Project (default open)
  { to: "/tasks", icon: CheckSquare, label: "Tugas", id: "tasks", group: "main" },
  { to: "/projects", icon: FolderKanban, label: "Project", id: "projects", group: "org" },
  { to: "/schedule", icon: CalendarDays, label: "Jadwal", id: "schedule", group: "collab" },

  // Bisnis & Kreatif
  { to: "/marketing", icon: Megaphone, label: "Marketing Hub", id: "marketing", group: "org", requiresMarketingAccess: true },
  { to: "/mini-studio", icon: Palette, label: "Mini Studio", id: "mini_studio", group: "org", requiresMiniStudioAccess: true },
  { to: "/marketplace", icon: ShoppingBag, label: "Marketplace", id: "marketplace", group: "collab", requiresMarketplace: true },

  // Tim & Perusahaan
  { to: "/hr", icon: UserCheck, label: "HR & Karyawan", id: "hr", group: "org", requiresHrAccess: true },
  { to: "/org", icon: Network, label: "Struktur Organisasi", id: "org", group: "org" },
  { to: "/groups", icon: Hash, label: "Grup", id: "groups", group: "collab" },
  { to: "/games", icon: Gamepad2, label: "Game", id: "games", group: "collab", requiresGames: true },

  // File & Referensi
  { to: "/directory", icon: HardDrive, label: "Direktori Drive", id: "directory", group: "collab" },
  { to: "/doc-vault", icon: FolderArchive, label: "Library", id: "doc_vault", group: "org", requiresSalesAccess: true },
  { to: "/archives", icon: Archive, label: "Arsip Dokumen", id: "archives", group: "sys", requiresArchiveAccess: true },

  // Pinned bottom
  { to: "/settings", icon: Settings, label: "Pengaturan", id: "settings", group: "sys" },
];

export const SIDEBAR_SECTIONS = {
  standaloneTopIds: ["home", "beranda", "messages", "sales"],
  groups: [
    {
      id: "work",
      labelKey: "nav_group_work",
      defaultLabel: "Kerja & Project",
      defaultOpen: true,
      itemIds: ["tasks", "projects", "schedule"],
    },
    {
      id: "business",
      labelKey: "nav_group_business",
      defaultLabel: "Bisnis & Kreatif",
      defaultOpen: false,
      itemIds: ["marketing", "mini_studio", "marketplace"],
    },
    {
      id: "people",
      labelKey: "nav_group_people",
      defaultLabel: "Tim & Perusahaan",
      defaultOpen: false,
      itemIds: ["hr", "org", "groups", "games"],
    },
    {
      id: "files",
      labelKey: "nav_group_files",
      defaultLabel: "File & Referensi",
      defaultOpen: false,
      itemIds: ["directory", "doc_vault", "archives"],
    },
  ],
  pinnedBottomIds: ["settings"],
};

export const DEFAULT_SIDEBAR_ORDER = DEFAULT_SIDEBAR_NAV.map((item) => item.id);

export function normalizeSidebarOrder(customOrder, items = DEFAULT_SIDEBAR_NAV) {
  const validIds = items.map((item) => item.id);
  const validSet = new Set(validIds);
  const seen = new Set();
  const ordered = [];

  if (Array.isArray(customOrder)) {
    for (const raw of customOrder) {
      const id = String(raw || "").trim();
      if (id && validSet.has(id) && !seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
  }

  for (const id of validIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }

  return ordered;
}

export function getOrderedSidebarNav(customOrder, items = DEFAULT_SIDEBAR_NAV) {
  const orderIds = normalizeSidebarOrder(customOrder, items);
  const byId = new Map(items.map((item) => [item.id, item]));
  return orderIds.map((id) => byId.get(id)).filter(Boolean);
}
