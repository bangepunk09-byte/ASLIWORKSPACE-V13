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

export function getLocalizedSalesWidgetMeta(t) {
  const tr = typeof t === "function" ? t : (_k, fb) => fb;
  return {
    kpi: {
      ...SALES_DASHBOARD_WIDGET_META.kpi,
      title: tr("sales_widget_kpi_title", SALES_DASHBOARD_WIDGET_META.kpi.title),
      desc: tr("sales_widget_kpi_desc", SALES_DASHBOARD_WIDGET_META.kpi.desc),
    },
    funnel: {
      ...SALES_DASHBOARD_WIDGET_META.funnel,
      title: tr("sales_widget_funnel_title", SALES_DASHBOARD_WIDGET_META.funnel.title),
      desc: tr("sales_widget_funnel_desc", SALES_DASHBOARD_WIDGET_META.funnel.desc),
    },
    followups: {
      ...SALES_DASHBOARD_WIDGET_META.followups,
      title: tr("sales_widget_followups_title", SALES_DASHBOARD_WIDGET_META.followups.title),
      desc: tr("sales_widget_followups_desc", SALES_DASHBOARD_WIDGET_META.followups.desc),
    },
    legal_invoice: {
      ...SALES_DASHBOARD_WIDGET_META.legal_invoice,
      title: tr("sales_widget_legal_invoice_title", SALES_DASHBOARD_WIDGET_META.legal_invoice.title),
      desc: tr("sales_widget_legal_invoice_desc", SALES_DASHBOARD_WIDGET_META.legal_invoice.desc),
    },
    pic_performance: {
      ...SALES_DASHBOARD_WIDGET_META.pic_performance,
      title: tr("sales_widget_pic_performance_title", SALES_DASHBOARD_WIDGET_META.pic_performance.title),
      desc: tr("sales_widget_pic_performance_desc", SALES_DASHBOARD_WIDGET_META.pic_performance.desc),
    },
    client_lifecycle: {
      ...SALES_DASHBOARD_WIDGET_META.client_lifecycle,
      title: tr("sales_widget_client_lifecycle_title", SALES_DASHBOARD_WIDGET_META.client_lifecycle.title),
      desc: tr("sales_widget_client_lifecycle_desc", SALES_DASHBOARD_WIDGET_META.client_lifecycle.desc),
    },
  };
}

export const BOOKING_DASHBOARD_WIDGET_META = {
  kpi: {
    title: "KPI Booking Aktif, Booked & DP",
    desc: "Ringkasan nilai booking aktif, slot hold tunggu DP, booked lunas, dan total DP terverifikasi",
    icon: TrendingUp,
  },
  funnel: {
    title: "Funnel 7 Tahap Booking & Hold Slot",
    desc: "Distribusi client per tahap booking serta daftar hold slot yang menunggu konfirmasi DP",
    icon: BarChart3,
  },
  followups: {
    title: "Jadwal Acara Terdekat & Follow-Up",
    desc: "Prioritas acara 7 hari ke depan dan client booking lengkap dengan tombol cepat WhatsApp",
    icon: CalendarClock,
  },
  legal_invoice: {
    title: "Invoice DP/Pelunasan & Kapasitas Outlet",
    desc: "Pantau tagihan invoice DP atau pelunasan serta ringkasan ruangan per outlet F&B",
    icon: Scale,
  },
  pic_performance: {
    title: "Performa Booking per PIC",
    desc: "Perbandingan client aktif, potensi booking, hold slot, dan DP terverifikasi tiap PIC",
    icon: Users,
  },
  client_lifecycle: {
    title: "Booking Terkonfirmasi & Acara Selesai",
    desc: "Daftar event yang sudah terverifikasi DP, lunas, atau selesai dilaksanakan",
    icon: RefreshCw,
  },
};

