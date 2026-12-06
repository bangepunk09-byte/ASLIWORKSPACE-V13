import { Link } from "react-router-dom";
import { ArrowLeft, FileQuestion } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div
      className="flex min-h-screen w-full items-center justify-center bg-background p-6 text-ink font-sans"
      data-testid="not-found-page"
    >
      <div className="w-full max-w-md rounded-[28px] border border-slate-200/90 dark:border-slate-800 bg-surface p-8 text-center shadow-sm space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-surface2 text-sub">
          <FileQuestion size={26} />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-extrabold uppercase tracking-widest text-sub tabular-nums">404</p>
          <h1 className="text-xl font-extrabold tracking-tight text-ink">
            Halaman Tidak Ditemukan
          </h1>
          <p className="text-xs leading-relaxed text-sub">
            Alamat halaman yang Anda buka tidak tersedia atau telah dipindahkan.
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-brand px-5 text-xs font-bold text-white hover:bg-brand-hover transition-colors"
        >
          <ArrowLeft size={14} />
          <span>Kembali ke Beranda</span>
        </Link>
      </div>
    </div>
  );
}
