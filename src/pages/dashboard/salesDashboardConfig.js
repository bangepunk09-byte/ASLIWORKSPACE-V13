import {
  TrendingUp,
  BarChart3,
  CalendarClock,
  Scale,
  Users,
  RefreshCw,
} from "lucide-react";

export const SALES_WIDGET_KEYS = [
  "kpi",
  "funnel",
  "followups",
  "legal_invoice",
  "pic_performance",
  "client_lifecycle",
];

export const DEFAULT_SALES_DASHBOARD_LAYOUT = {
  order: [...SALES_WIDGET_KEYS],
  visible: {
    kpi: true,
    funnel: true,
    followups: true,
    legal_invoice: true,
    pic_performance: true,
    client_lifecycle: true,
  },
  density: "spacious",
};

export const SALES_DASHBOARD_WIDGET_META = {
  kpi: {
    title: "KPI Pipeline Aktif & Deal Tahap Akhir",
    desc: "Ringkasan nilai pipeline aktif, deal tahap akhir, deal tertahan SLA, dan kepatuhan follow-up",
    icon: TrendingUp,
  },
  funnel: {
    title: "Funnel 10 Proses & Deal Tertahan SLA",
    desc: "Distribusi deal per proses serta daftar deal yang melewati batas hari",
    icon: BarChart3,
  },
  followups: {
    title: "Daftar Follow-Up Hari Ini & Terlewat",
    desc: "Agenda tindak lanjut prioritas lengkap dengan akses cepat WhatsApp & Email",
    icon: CalendarClock,
  },
  legal_invoice: {
    title: "Antrean Dokumen Legal & Status Invoice",
    desc: "Pantau posisi draf NDA/PKS serta tagihan invoice menunggak atau berjalan",
    icon: Scale,
  },
  pic_performance: {
    title: "Performa & Beban Deal per PIC Sales",
    desc: "Perbandingan jumlah deal aktif, nilai pipeline, dan win rate tiap PIC",
    icon: Users,
  },
  client_lifecycle: {
    title: "Siklus Klien Aktif, Upsell & Kontrak Berakhir",
    desc: "Jadwal check-in 30 hari, peluang upsell 60 hari, dan pengingat perpanjangan kontrak",
    icon: RefreshCw,
  },
};
