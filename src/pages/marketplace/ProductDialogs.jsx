import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Star,
  Heart,
  ShoppingCart,
  MessageCircle,
  MapPin,
  PackageCheck,
  Upload,
  Plus,
  Minus,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { api, errMsg, uploadFile } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { playSound } from "../../lib/sound";
import { upsertConversationInCache } from "../../lib/workspaceCaches";
import { Avatar } from "../../components/common";
import { markMarketplaceListingDeleted } from "./marketplaceStore";
import { useDraftPersistence } from "../../hooks/useDraft";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../../components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "../../components/ui/select";
import {
  MARKETPLACE_CATEGORIES,
  PRODUCT_CONDITIONS,
  DELIVERY_OPTIONS,
  STUDIO_PRODUCT_PRESETS,
  resolveProductImage,
  getMarketplaceCategoryLabel,
  getProductConditionLabel,
  formatIDR,
} from "./catalogAssets";
import { IdrCurrencyInput, parseIdrDigits } from "../../components/ui/idr-currency-input";

export function ProductDetailDialog({
  item,
  reviews = [],
  liked = false,
  me,
  onClose,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
  onEdit,
  onRequestDelete,
}) {
  const { t } = useApp();
  const navigate = useNavigate();
  const [variant, setVariant] = useState("");
  const [qty, setQty] = useState(1);
  const [chatBusy, setChatBusy] = useState(false);

  useEffect(() => {
    if (item) {
      setVariant(item.variants?.[0] || t("mkt_variant_standard", "Standar"));
      setQty(1);
    }
  }, [item]);

  if (!item) return null;
  const itemReviews = reviews.filter((r) => r.listing_id === item.id);
  const isOwner = item.seller_id === me?.user_id;
  const isSeedItem = String(item.id || "").startsWith("mkt_seed_");
  const canEdit = isOwner || me?.role === "super_admin" || me?.role === "admin" || isSeedItem;
  const imgSrc = resolveProductImage(item);
  const outOfStock = Number(item.stock || 0) <= 0;

  const handleChatSeller = async () => {
    if (!item.seller_id) return;
    // Check 0ms local conversation cache first
    try {
      const cachedConvs = JSON.parse(localStorage.getItem(`circle_convs_cache_${me?.user_id}`) || "[]");
      const existing = cachedConvs.find((c) => {
        if (!c || c.type !== "dm" || String(c.id || "").startsWith("conv_circle_")) return false;
        const mems = c.member_ids || c.members || [];
        return mems.includes(me?.user_id) && mems.includes(item.seller_id);
      });
      if (existing?.id) {
        onClose();
        navigate(`/messages/${existing.id}`);
        return;
      }
    } catch {}

    setChatBusy(true);
    try {
      const { data } = await api.post("/conversations/dm", { user_id: item.seller_id });
      if (data?.id) upsertConversationInCache(data, me?.user_id);
      onClose();
      navigate(`/messages/${data.id}`);
    } catch (e) {
      toast.error(errMsg(e, t("mkt_pdp_chat_err", "Gagal membuka chat dengan penjual")));
    } finally {
      setChatBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl p-0 overflow-hidden bg-surface rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 max-h-[90dvh] flex flex-col gap-0">
        <div className="flex-1 min-h-0 overflow-y-auto scroll-thin grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          {/* Left Product Photography & Seller Summary */}
          <div className="bg-surface2/70 flex flex-col gap-3.5 p-4 sm:p-6 border-b md:border-b-0 md:border-r">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700/60 shrink-0">
              <img
                src={imgSrc}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => onToggleWishlist(item.id)}
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 dark:bg-slate-900/90 text-ink shadow-sm hover:scale-105 transition-transform cursor-pointer"
                aria-label={t("mkt_pdp_wishlist_aria", "Simpan ke Favorit")}
                data-testid="pdp-wishlist-btn"
              >
                <Heart size={18} className={liked ? "fill-rose-500 text-rose-500" : "text-sub"} />
              </button>
            </div>

            {/* Seller Info & Direct Chat */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border bg-surface p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar user={item.seller || { name: item.seller_name }} size={40} />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-ink truncate leading-snug pb-0.5">
                    {item.seller?.name || item.seller_name}
                  </p>
                  <p className="text-[11px] text-sub truncate leading-snug">
                    {item.seller?.department || item.seller_department || "Workspace"} · {item.pickup_location || t("mkt_hq_default", "Kantor Pusat")}
                  </p>
                </div>
              </div>
              {!isOwner && (
                <button
                  type="button"
                  disabled={chatBusy}
                  onClick={handleChatSeller}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border bg-surface2 px-3 text-xs font-semibold text-ink hover:bg-surface transition-colors cursor-pointer"
                  data-testid="pdp-chat-seller-btn"
                >
                  <MessageCircle size={14} className="text-brand" />
                  <span>{chatBusy ? t("mkt_opening", "Membuka...") : t("mkt_pdp_chat_seller_btn", "Chat Penjual")}</span>
                </button>
              )}
            </div>

            {/* Delivery & Payment Summary */}
            <div className="rounded-2xl border bg-surface p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-ink">{t("mkt_pdp_handover_title", "Opsi Serah Terima")}</span>
                <span className="text-[11px] text-sub">{item.pickup_location || t("mkt_hq_default", "Kantor Pusat")}</span>
              </div>
              <p className="text-[11px] text-sub leading-relaxed">
                {(Array.isArray(item.delivery_options) && item.delivery_options.length > 0
                  ? item.delivery_options
                  : ["pickup_office", "desk_delivery"]
                )
                  .map((id) => {
                    const found = DELIVERY_OPTIONS.find((d) => d.id === id);
                    return found ? (found.labelKey ? t(found.labelKey, found.label) : found.label) : id;
                  })
                  .join(" · ")}
              </p>
              <p className="text-[11px] text-sub border-t pt-2">
                {t("mkt_pdp_supports_prefix", "Mendukung:")} <span className="font-semibold text-ink">{t("mkt_pdp_supports_list", "QRIS · Transfer Bank / VA · E-Wallet · Potong Gaji · COD")}</span>
              </p>
            </div>
          </div>

          {/* Right Purchase Details & Controls */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <DialogHeader className="text-left space-y-1.5 pr-9">
                <p className="text-[11px] font-bold uppercase tracking-wider text-sub">
                  {getMarketplaceCategoryLabel(item.category, t)} · {getProductConditionLabel(item.condition, t)} · {t("mkt_pdp_sold_prefix", "Terjual")} {item.sold_count || 0}
                </p>
                <DialogTitle className="text-xl sm:text-2xl font-extrabold text-ink leading-snug">
                  {item.title}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {t("mkt_pdp_sr_desc", "Detail produk marketplace employee dan opsi pembelian.")}
                </DialogDescription>
              </DialogHeader>

              {/* Price + Rating Row */}
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-2xl font-extrabold text-ink tabular-nums">
                    {formatIDR(item.price)}
                  </span>
                  {item.compare_price && item.compare_price > item.price && (
                    <span className="text-sm text-sub line-through tabular-nums">
                      {formatIDR(item.compare_price)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                  <Star size={14} className="fill-amber-400 text-amber-400" />
                  <span className="tabular-nums">{Number(item.rating_avg || 0) > 0 ? item.rating_avg : t("mkt_cond_new", "Baru")}</span>
                  {item.rating_count > 0 && (
                    <span className="text-sub">({item.rating_count} {t("mkt_pdp_review_unit", "ulasan")})</span>
                  )}
                </div>
              </div>

              <p className="text-sm text-sub leading-relaxed whitespace-pre-line">
                {item.description || t("mkt_pdp_no_desc", "Tidak ada deskripsi tambahan.")}
              </p>

              {/* Variants Selector */}
              {Array.isArray(item.variants) && item.variants.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-sub">{t("mkt_pdp_choose_variant", "Pilih Varian")}</p>
                  <div className="flex flex-wrap gap-2">
                    {item.variants.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setVariant(v)}
                        className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          variant === v
                            ? "border-brand bg-brand text-white"
                            : "bg-surface2 text-ink hover:bg-surface"
                        }`}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quantity & Stock */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-sub mb-1.5">{t("mkt_pdp_qty_label", "Jumlah")}</p>
                  <div className="inline-flex items-center rounded-xl border bg-surface2 p-0.5">
                    <button
                      type="button"
                      disabled={qty <= 1}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-ink hover:bg-surface disabled:opacity-40 cursor-pointer"
                      aria-label={t("mkt_pdp_dec_qty_aria", "Kurangi jumlah")}
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-10 text-center text-sm font-bold tabular-nums text-ink">{qty}</span>
                    <button
                      type="button"
                      disabled={qty >= Number(item.stock || 1)}
                      onClick={() => setQty((q) => Math.min(Number(item.stock || 1), q + 1))}
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-ink hover:bg-surface disabled:opacity-40 cursor-pointer"
                      aria-label={t("mkt_pdp_inc_qty_aria", "Tambah jumlah")}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>

                <div className="text-right">
                  <p className="text-xs text-sub flex items-center justify-end gap-1">
                    <PackageCheck size={14} className="text-emerald-600" />
                    <span>
                      {t("mkt_pdp_stock_avail", "Stok tersedia:")}{" "}
                      <strong className="text-ink tabular-nums">{item.stock}</strong>
                    </span>
                  </p>
                  <p className="text-[11px] text-sub mt-0.5 flex items-center justify-end gap-1">
                    <MapPin size={12} />
                    <span>{item.pickup_location || t("mkt_hq_default", "Kantor Pusat")}</span>
                  </p>
                </div>
              </div>

              {/* Reviews Preview */}
              {itemReviews.length > 0 && (
                <div className="rounded-2xl border bg-surface2/40 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-ink">{t("mkt_pdp_buyer_reviews", "Ulasan Pembeli")} ({itemReviews.length})</p>
                  <div className="space-y-2 max-h-36 overflow-y-auto scroll-thin pr-1">
                    {itemReviews.map((rev) => (
                      <div key={rev.id} className="text-xs border-b border-slate-200/60 dark:border-slate-800 pb-2 last:border-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-ink">{rev.buyer_name}</span>
                          <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold tabular-nums">
                            <Star size={11} className="fill-amber-400 text-amber-400" /> {rev.rating}
                          </span>
                        </div>
                        {rev.comment && <p className="text-sub mt-0.5">{rev.comment}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Purchase CTAs */}
            <div className="pt-3 border-t flex flex-wrap items-center gap-2.5">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEdit(item);
                    }}
                    className="h-11 rounded-xl border bg-surface2 px-4 text-xs font-bold text-ink hover:bg-surface transition-colors cursor-pointer"
                    data-testid="pdp-edit-product-btn"
                  >
                    {t("mkt_pdp_edit_btn", "Edit Produk")}
                  </button>
                  {onRequestDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequestDelete(item);
                      }}
                      className="h-11 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 text-xs font-bold text-rose-600 hover:bg-rose-100 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      data-testid="pdp-delete-product-btn"
                    >
                      <Trash2 size={15} />
                      <span>{t("mkt_delete_short", "Hapus")}</span>
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  onAddToCart(item, variant || item.variants?.[0] || t("mkt_variant_standard", "Standar"), qty);
                  onClose();
                }}
                className="flex-1 min-w-[140px] h-11 rounded-xl border border-brand/30 bg-brand/5 text-brand text-xs sm:text-sm font-bold hover:bg-brand/10 transition-colors flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
                data-testid="pdp-add-cart-btn"
              >
                <ShoppingCart size={16} />
                <span>{t("mkt_add_to_cart_label", "+ Keranjang")}</span>
              </button>
              <button
                type="button"
                disabled={outOfStock}
                onClick={() => onBuyNow(item, variant || item.variants?.[0] || t("mkt_variant_standard", "Standar"), qty)}
                className="flex-1 min-w-[140px] h-11 rounded-xl bg-brand text-white text-xs sm:text-sm font-bold shadow-sm hover:opacity-95 transition-opacity disabled:opacity-40 cursor-pointer"
                data-testid="pdp-buy-now-btn"
              >
                {outOfStock ? t("mkt_sold_out_label", "Stok Habis") : t("mkt_pdp_buy_now_btn", "Beli Sekarang")}
              </button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ListingFormDialog({ open, editingItem, me, onClose, onSaved, onDeleted }) {
  const { t } = useApp();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [comparePrice, setComparePrice] = useState("");
  const [category, setCategory] = useState("Barang");
  const [condition, setCondition] = useState("Baru");
  const [stock, setStock] = useState("1");
  const [variantsText, setVariantsText] = useState("");
  const [pickupLocation, setPickupLocation] = useState("");
  const [description, setDescription] = useState("");
  const [deliveryOpts, setDeliveryOpts] = useState(["pickup_office", "desk_delivery"]);
  const [imageFileId, setImageFileId] = useState(null);
  const [imageKey, setImageKey] = useState("seed_charger");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const listingBaseline = useMemo(() => {
    if (editingItem) {
      return {
        title: editingItem.title || "",
        price: parseIdrDigits(editingItem.price ?? ""),
        comparePrice: editingItem.compare_price ? parseIdrDigits(editingItem.compare_price) : "",
        category: editingItem.category || "Barang",
        condition: editingItem.condition || "Baru",
        stock: String(editingItem.stock ?? 1),
        variantsText: Array.isArray(editingItem.variants) ? editingItem.variants.join(", ") : "",
        pickupLocation: editingItem.pickup_location || "",
        description: editingItem.description || "",
        deliveryOpts:
          Array.isArray(editingItem.delivery_options) && editingItem.delivery_options.length > 0
            ? editingItem.delivery_options
            : ["pickup_office", "desk_delivery"],
        imageFileId: editingItem.image_file_id || null,
        imageKey: editingItem.image_key || "seed_charger",
      };
    }
    return {
      title: "",
      price: "",
      comparePrice: "",
      category: "Barang",
      condition: "Baru",
      stock: "1",
      variantsText: "",
      pickupLocation: "",
      description: "",
      deliveryOpts: ["pickup_office", "desk_delivery"],
      imageFileId: null,
      imageKey: "seed_charger",
    };
  }, [editingItem]);

  const listingDraftValue = useMemo(
    () => ({
      title,
      price,
      comparePrice,
      category,
      condition,
      stock,
      variantsText,
      pickupLocation,
      description,
      deliveryOpts,
      imageFileId,
      imageKey,
    }),
    [title, price, comparePrice, category, condition, stock, variantsText, pickupLocation, description, deliveryOpts, imageFileId, imageKey]
  );

  const { clearDraft: clearListingDraft } = useDraftPersistence({
    scopeKey: open ? `marketplace:product:${editingItem?.id || "new"}` : null,
    userId: me?.user_id,
    enabled: Boolean(open && me?.user_id),
    value: listingDraftValue,
    baselineValue: listingBaseline,
    onRestore: (saved) => {
      const v = saved?.value;
      if (v && typeof v === "object") {
        setTitle(typeof v.title === "string" ? v.title : listingBaseline.title);
        setPrice(typeof v.price === "string" ? v.price : listingBaseline.price);
        setComparePrice(typeof v.comparePrice === "string" ? v.comparePrice : listingBaseline.comparePrice);
        setCategory(v.category || listingBaseline.category);
        setCondition(v.condition || listingBaseline.condition);
        setStock(typeof v.stock === "string" ? v.stock : listingBaseline.stock);
        setVariantsText(typeof v.variantsText === "string" ? v.variantsText : listingBaseline.variantsText);
        setPickupLocation(typeof v.pickupLocation === "string" ? v.pickupLocation : listingBaseline.pickupLocation);
        setDescription(typeof v.description === "string" ? v.description : listingBaseline.description);
        setDeliveryOpts(Array.isArray(v.deliveryOpts) ? v.deliveryOpts : listingBaseline.deliveryOpts);
        setImageFileId(v.imageFileId ?? listingBaseline.imageFileId);
        setImageKey(v.imageKey || listingBaseline.imageKey);
      } else {
        setTitle(listingBaseline.title);
        setPrice(listingBaseline.price);
        setComparePrice(listingBaseline.comparePrice);
        setCategory(listingBaseline.category);
        setCondition(listingBaseline.condition);
        setStock(listingBaseline.stock);
        setVariantsText(listingBaseline.variantsText);
        setPickupLocation(listingBaseline.pickupLocation);
        setDescription(listingBaseline.description);
        setDeliveryOpts(listingBaseline.deliveryOpts);
        setImageFileId(listingBaseline.imageFileId);
        setImageKey(listingBaseline.imageKey);
      }
    },
  });

  useEffect(() => {
    if (!open) setConfirmDeleteOpen(false);
  }, [open]);

  const handleUploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const up = await uploadFile(file);
      const id = up?.id || up?.file_id || up?.data?.id;
      if (!id) throw new Error(t("mkt_listing_photo_id_err", "Gagal mendapatkan ID foto"));
      setImageFileId(id);
      toast.success(t("mkt_listing_photo_uploaded", "Foto produk berhasil diunggah!"));
    } catch (err) {
      toast.error(errMsg(err, t("mkt_listing_photo_upload_err", "Gagal mengunggah foto produk")));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const toggleDelivery = (id) => {
    setDeliveryOpts((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return toast.error(t("mkt_listing_title_req", "Judul produk atau jasa wajib diisi."));
    if (Number(price) < 1000) return toast.error(t("mkt_listing_price_min", "Harga minimal Rp 1.000."));

    const payload = {
      title: title.trim(),
      price: Number(price),
      compare_price: comparePrice ? Number(comparePrice) : null,
      category,
      condition,
      stock: Math.max(0, Number(stock || 1)),
      variants: variantsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      pickup_location: pickupLocation.trim() || `Meja ${me?.department || "Kantor"}`,
      description: description.trim(),
      delivery_options: deliveryOpts,
      image_file_id: imageFileId,
      image_key: imageKey,
    };

    const now = new Date().toISOString();
    const optimisticListing = editingItem
      ? { ...editingItem, ...payload, updated_at: now }
      : {
          id: `mkt_${Date.now()}_opt`,
          ...payload,
          sold_count: 0,
          rating_avg: 0,
          rating_count: 0,
          seller_id: me?.user_id,
          seller_name: me?.name || t("mkt_actor_self", "Saya"),
          seller_department: me?.department || "Workspace",
          seller: {
            user_id: me?.user_id,
            name: me?.name || t("mkt_actor_self", "Saya"),
            avatar: me?.avatar || me?.picture || "",
            department: me?.department || "Workspace",
          },
          status: "active",
          created_at: now,
          updated_at: now,
        };

    // 0ms optimistic update + close dialog immediately
    clearListingDraft();
    onSaved?.(optimisticListing);
    onClose();
    toast.success(
      editingItem
        ? t("mkt_listing_updated_toast", "Produk berhasil diperbarui!")
        : t("mkt_listing_published_toast", "Produk berhasil ditayangkan ke Marketplace!")
    );

    setSaving(true);
    try {
      if (editingItem) {
        const { data } = await api.put(`/marketplace/listings/${editingItem.id}`, payload);
        onSaved?.(data);
      } else {
        const { data } = await api.post("/marketplace/listings", payload);
        onSaved?.(data, optimisticListing.id);
      }
    } catch (err) {
      toast.error(errMsg(err, t("mkt_listing_save_err", "Gagal menyimpan produk")));
      onSaved?.();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingItem) return;
    const targetId = editingItem.id;
    setConfirmDeleteOpen(false);
    playSound("delete");
    markMarketplaceListingDeleted(targetId, me?.user_id);
    onDeleted?.(targetId);
    onClose();
    toast.success(t("mkt_toast_deleted_listing", "Produk berhasil dihapus dari Marketplace."));
    setDeleting(true);
    try {
      await api.delete(`/marketplace/listings/${targetId}`);
    } catch (err) {
      toast.error(errMsg(err, t("mkt_err_delete_listing", "Gagal menghapus produk")));
    } finally {
      setDeleting(false);
    }
  };

  const previewUrl = resolveProductImage({ image_file_id: imageFileId, image_key: imageKey });

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl p-0 bg-surface rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 max-h-[90dvh] flex flex-col gap-0 overflow-hidden">
        <DialogHeader className="px-5 pt-5 pb-3 border-b text-left pr-10">
          <DialogTitle className="text-lg font-extrabold text-ink">
            {editingItem ? t("mkt_listing_edit_title", "Edit Produk / Jasa") : t("mkt_listing_create_title", "Jual Barang atau Jasa")}
          </DialogTitle>
          <DialogDescription className="text-xs text-sub">
            {t("mkt_listing_form_subtitle", "Tawarkan produk preloved, makanan, elektronik, atau keahlian ke sesama rekan kantor.")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto scroll-thin p-5 space-y-4">
          {/* Image Picker */}
          <div className="flex flex-col sm:flex-row gap-4 rounded-2xl border bg-surface2/50 p-3.5">
            <img
              src={previewUrl}
              alt="Preview"
              className="h-32 w-full sm:w-44 rounded-xl object-cover border bg-surface shrink-0"
            />
            <div className="flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white cursor-pointer hover:opacity-90">
                  <Upload size={14} />
                  <span>{uploading ? t("mkt_uploading", "Mengunggah...") : t("mkt_listing_upload_photo_btn", "Unggah Foto Produk")}</span>
                  <input type="file" accept="image/*" hidden onChange={handleUploadPhoto} />
                </label>
                {imageFileId && (
                  <button
                    type="button"
                    onClick={() => setImageFileId(null)}
                    className="h-9 rounded-xl border bg-surface px-3 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
                  >
                    {t("mkt_listing_use_template_btn", "Pakai Template")}
                  </button>
                )}
              </div>
              <p className="text-[11px] font-semibold text-sub">{t("mkt_listing_quick_preset_hint", "Atau pilih ilustrasi cepat:")}</p>
              <div className="flex flex-wrap gap-1.5">
                {STUDIO_PRODUCT_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => {
                      setImageFileId(null);
                      setImageKey(p.key);
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                      !imageFileId && imageKey === p.key
                        ? "border-brand bg-brand/10 text-brand"
                        : "bg-surface text-sub hover:text-ink"
                    }`}
                  >
                    {p.labelKey ? t(p.labelKey, p.label) : p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_name_label", "Nama Produk / Jasa *")}</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("mkt_listing_name_placeholder", "Contoh: Tumbler Corkcicle 16oz Matte Black")}
              className="h-10 w-full rounded-xl border bg-surface2 px-3 text-sm outline-none focus:border-brand"
              data-testid="listing-title-input"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="col-span-1 sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_price_label", "Harga Jual (Rp) *")}</label>
              <IdrCurrencyInput
                required
                value={price}
                onValueChange={setPrice}
                placeholder="150.000"
                className="h-10 w-full rounded-xl border bg-surface2 px-3 text-sm font-bold tabular-nums outline-none focus:border-brand"
                data-testid="listing-price-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_compare_price_label", "Harga Coret")}</label>
              <IdrCurrencyInput
                value={comparePrice}
                onValueChange={setComparePrice}
                placeholder="220.000"
                className="h-10 w-full rounded-xl border bg-surface2 px-3 text-sm tabular-nums outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_stock_label", "Stok *")}</label>
              <input
                type="number"
                required
                min={0}
                max={999}
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="h-10 w-full rounded-xl border bg-surface2 px-3 text-sm tabular-nums outline-none focus:border-brand"
                data-testid="listing-stock-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_category_label", "Kategori")}</label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="h-10 w-full rounded-xl bg-surface2 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MARKETPLACE_CATEGORIES.filter((c) => c !== "Semua").map((c) => (
                    <SelectItem key={c} value={c}>
                      {getMarketplaceCategoryLabel(c, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_condition_label", "Kondisi / Tipe")}</label>
              <Select value={condition} onValueChange={setCondition}>
                <SelectTrigger className="h-10 w-full rounded-xl bg-surface2 text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRODUCT_CONDITIONS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {getProductConditionLabel(c, t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_variants_label", "Varian (pisahkan dengan koma)")}</label>
              <input
                value={variantsText}
                onChange={(e) => setVariantsText(e.target.value)}
                placeholder={t("mkt_listing_variants_placeholder", "Mis. Hitam, Putih, Ukuran M")}
                className="h-10 w-full rounded-xl border bg-surface2 px-3 text-sm outline-none focus:border-brand"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_pickup_label", "Lokasi Pengambilan / Meja")}</label>
              <input
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                placeholder={t("mkt_listing_pickup_placeholder", "Mis. Meja Engineering Lt. 4")}
                className="h-10 w-full rounded-xl border bg-surface2 px-3 text-sm outline-none focus:border-brand"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold text-sub">{t("mkt_listing_delivery_label", "Opsi Pengiriman / Serah Terima")}</label>
            <div className="flex flex-wrap gap-2">
              {DELIVERY_OPTIONS.map((opt) => {
                const active = deliveryOpts.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleDelivery(opt.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      active ? "border-brand bg-brand/10 text-brand" : "bg-surface2 text-sub hover:text-ink"
                    }`}
                  >
                    {opt.labelKey ? t(opt.labelKey, opt.label) : opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-sub">{t("mkt_listing_desc_label", "Deskripsi Lengkap")}</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("mkt_listing_desc_placeholder", "Jelaskan detail kondisi, kelengkapan, atau jadwal ketersediaan...")}
              className="w-full rounded-xl border bg-surface2 p-3 text-sm outline-none focus:border-brand resize-none"
            />
          </div>

          <DialogFooter className="pt-3 border-t flex flex-wrap items-center justify-between gap-2">
            {editingItem ? (
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(true)}
                className="h-10 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 text-xs font-bold text-rose-600 hover:bg-rose-100 flex items-center gap-1.5 cursor-pointer"
                data-testid="listing-delete-btn"
              >
                <Trash2 size={14} />
                <span>{deleting ? t("mkt_deleting", "Menghapus...") : t("mkt_delete_product_btn", "Hapus Produk")}</span>
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="h-10 rounded-xl border bg-surface px-4 text-xs font-semibold text-sub hover:text-ink cursor-pointer"
              >
                {t("mkt_cancel_btn", "Batal")}
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="h-10 rounded-xl bg-brand px-5 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
                data-testid="listing-submit-btn"
              >
                {saving ? t("mkt_saving", "Menyimpan...") : editingItem ? t("mkt_listing_save_changes_btn", "Simpan Perubahan") : t("mkt_listing_publish_btn", "Terbitkan Sekarang")}
              </button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>

      <DeleteProductConfirmDialog
        item={confirmDeleteOpen ? editingItem : null}
        busy={deleting}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={handleDelete}
      />
    </Dialog>
  );
}

export function DeleteProductConfirmDialog({ item, busy = false, onClose, onConfirm }) {
  const { t } = useApp();
  if (!item) return null;
  const imgSrc = resolveProductImage(item);

  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && !busy && onClose?.()}>
      <DialogContent
        className="max-w-md p-0 overflow-hidden bg-surface rounded-2xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl"
        data-testid="delete-product-confirm-dialog"
      >
        <div className="p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400">
              <AlertTriangle size={24} />
            </div>
            <div className="space-y-1 pr-4">
              <DialogTitle className="text-base sm:text-lg font-extrabold text-ink leading-snug">
                {t("mkt_delete_confirm_title", "Apakah Anda yakin ingin menghapus produk Anda?")}
              </DialogTitle>
              <DialogDescription className="text-xs text-sub leading-relaxed">
                {t("mkt_delete_confirm_desc", "Produk yang dihapus akan hilang secara permanen dari katalog Marketplace dan tidak dapat dikembalikan.")}
              </DialogDescription>
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-2xl border bg-surface2/70 p-3">
            <img
              src={imgSrc}
              alt={item.title}
              className="h-14 w-14 rounded-xl object-cover border bg-surface shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-ink truncate leading-snug pb-0.5">
                {item.title}
              </p>
              <p className="text-xs font-extrabold text-brand tabular-nums">
                {formatIDR(item.price)}
              </p>
              <p className="text-[11px] text-sub truncate">
                {getMarketplaceCategoryLabel(item.category || "Barang", t)} · {t("mkt_stock_prefix", "Stok:")} {item.stock ?? 0}
              </p>
            </div>
          </div>

          <DialogFooter className="pt-2 flex flex-row items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="h-10 rounded-xl border bg-surface px-4 text-xs font-bold text-sub hover:text-ink hover:bg-surface2 transition-colors cursor-pointer"
              data-testid="cancel-delete-product-btn"
            >
              {t("mkt_cancel_btn", "Batal")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              className="h-10 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 text-xs font-bold text-white shadow-sm inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
              data-testid="confirm-delete-product-btn"
            >
              <Trash2 size={14} />
              <span>{busy ? t("mkt_deleting", "Menghapus...") : t("mkt_delete_confirm_yes_btn", "Ya, Hapus Produk")}</span>
            </button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
