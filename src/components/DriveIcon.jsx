import {
  Folder,
  FolderKanban,
  FolderLock,
  FolderGit2,
  FolderHeart,
  HardDrive,
  FileSpreadsheet,
  FileCode2,
  Briefcase,
  Sparkles,
} from "lucide-react";

export const DRIVE_ICON_MAP = {
  Folder,
  FolderKanban,
  FolderLock,
  FolderGit2,
  FolderHeart,
  HardDrive,
  FileSpreadsheet,
  FileCode2,
  Briefcase,
  Sparkles,
};

export const DRIVE_COLOR_PRESETS = [
  "#FF5364",
  "#2563EB",
  "#10B981",
  "#8B5CF6",
  "#F59E0B",
  "#EC4899",
  "#06B6D4",
  "#F97316",
  "#4F46E5",
  "#1E293B",
];

export function DriveIcon({ name, size = 20, className = "", style }) {
  const IconComp = DRIVE_ICON_MAP[name] || Folder;
  return <IconComp size={size} className={className} style={style} />;
}
