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
  { to: "/", icon: Home, label: "Dashboard", id: "home", group: "main" },
  { to: "/beranda", icon: Newspaper, label: "Beranda", id: "beranda", group: "main" },
  { to: "/messages", icon: MessageCircle, label: "Pesan", id: "messages", group: "main" },
  { to: "/schedule", icon: CalendarDays, label: "Jadwal", id: "schedule", group: "collab" },
  { to: "/groups", icon: Hash, label: "Grup", id: "groups", group: "collab" },
  { to: "/directory", icon: HardDrive, label: "Direktori Drive", id: "directory", group: "collab" },
  { to: "/marketplace", icon: ShoppingBag, label: "Marketplace", id: "marketplace", group: "collab", requiresMarketplace: true },
  { to: "/games", icon: Gamepad2, label: "Game", id: "games", group: "collab", requiresGames: true },
  { to: "/hr", icon: UserCheck, label: "HR & Karyawan", id: "hr", group: "org", requiresHrAccess: true },
  { to: "/sales", icon: TrendingUp, label: "Sales Pipeline", id: "sales", group: "org", requiresSalesAccess: true },
  { to: "/doc-vault", icon: FolderArchive, label: "Library", id: "doc_vault", group: "org", requiresSalesAccess: true },
  { to: "/marketing", icon: Megaphone, label: "Marketing Hub", id: "marketing", group: "org", requiresMarketingAccess: true },
  { to: "/mini-studio", icon: Palette, label: "Mini Studio", id: "mini_studio", group: "org", requiresMiniStudioAccess: true },
  { to: "/org", icon: Network, label: "Struktur Organisasi", id: "org", group: "org" },
  { to: "/tasks", icon: CheckSquare, label: "Tugas", id: "tasks", group: "main" },
  { to: "/projects", icon: FolderKanban, label: "Proyek", id: "projects", group: "org" },
  { to: "/archives", icon: Archive, label: "Arsip Dokumen", id: "archives", group: "sys", requiresArchiveAccess: true },
  { to: "/settings", icon: Settings, label: "Pengaturan", id: "settings", group: "sys" },
];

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
