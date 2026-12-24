import { useMemo, useState } from "react";
import { Pencil, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  formatMoney,
  ORDER_STATUSES,
  PRODUCT_CATEGORIES,
  type Currency,
} from "@shared-soundz/core";
import {
  ConfirmDeleteButton,
  ConservatoryImage,
  SlideOverSheet,
} from "@/components/StudioPrimitives.tsx";
import { apiFetch, type ProductDto } from "@/lib/api.ts";
import {
  AdminSearchBar,
  QueryStateGuard,
  SafeStatusSelect,
  StatusPill,
  SubTabBar,
  type AdminOrderDto,
} from "./AdminShared.tsx";

interface ProductDraft {
  id: string | null;
  name: string;
  category: string;
  description: string;
  priceNgn: number;
  priceUsd: number;
  stock: number;
  imageUrl: string;
  featured: boolean;
  active: boolean;
  specsText: string;
}

function emptyProductDraft(): ProductDraft {
  return {
    id: null,
    name: "",
    category: PRODUCT_CATEGORIES[0].slug,
    description: "",
    priceNgn: 150000,
    priceUsd: 150,
    stock: 5,
    imageUrl: "/images/digital-piano.jpg",
    featured: false,
    active: true,
    specsText: "Condition: Brand New · Technician Inspected",
  };
}

function draftFromProduct(p: ProductDto): ProductDraft {
  const specsText = Object.entries(p.specifications)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  return {
    id: p.id,
    name: p.name,
    category: p.category,
    description: p.description,
    priceNgn: p.priceNgn,
    priceUsd: p.priceUsd,
    stock: p.stock,
    imageUrl: p.images[0] ?? "/images/accessories.jpg",
    featured: p.featured,
    active: p.active,
    specsText,
  };
}

function parseSpecs(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(":");
    if (colon > 0) {
      const k = trimmed.slice(0, colon).trim();
      const v = trimmed.slice(colon + 1).trim();
      if (k && v) out[k] = v;
    } else {
      out["Detail"] = trimmed;
    }
  }
  return out;
}

export function StoreAdminSection({
  products,
  productsLoading,
  productsError,
  orders,
  ordersLoading,
  ordersError,
  onChanged,
  onRetry,
}: {
  products: ProductDto[];
  productsLoading: boolean;
  productsError: boolean;
  orders: AdminOrderDto[];
  ordersLoading: boolean;
  ordersError: boolean;
  onChanged: () => void;
  onRetry: () => void;
}) {
  const [subTab, setSubTab] = useState<"products" | "orders">("products");
  const [prodSearch, setProdSearch] = useState("");
  const [prodCatFilter, setProdCatFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");

  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<ProductDraft>(emptyProductDraft);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodCatFilter !== "all" && p.category !== prodCatFilter) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    });
  }, [products, prodSearch, prodCatFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== "all" && o.orderStatus !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.customerName.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.reference.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter]);

  const handleImageUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await apiFetch<{ url: string }>("/api/admin/uploads/image", {
        method: "POST",
        body: fd,
      });
      setDraft((prev) => ({ ...prev, imageUrl: res.url }));
      toast.success("Product image uploaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: draft.name,
        category: draft.category,
        description: draft.description,
        specifications: parseSpecs(draft.specsText),
        images: [draft.imageUrl || "/images/accessories.jpg"],
        priceNgn: Number(draft.priceNgn) || 0,
        priceUsd: Number(draft.priceUsd) || 0,
        stock: Number(draft.stock) || 0,
        featured: draft.featured,
        active: draft.active,
      };
      if (draft.id) {
        await apiFetch(`/api/admin/products/${draft.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success("Instrument updated.");
      } else {
        await apiFetch("/api/admin/products", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("Instrument added to store.");
      }
      setSheetOpen(false);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save instrument.");
    } finally {
      setSaving(false);
    }
  };

  const adjustStock = async (prod: ProductDto, delta: number) => {
    const nextStock = Math.max(0, prod.stock + delta);
    try {
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: prod.name,
          category: prod.category,
          description: prod.description,
          specifications: prod.specifications,
          images: prod.images,
          priceNgn: prod.priceNgn,
          priceUsd: prod.priceUsd,
          stock: nextStock,
          featured: prod.featured,
          active: prod.active,
        }),
      });
      toast.success(`Stock updated to ${nextStock}.`);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update stock.");
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      await apiFetch(`/api/admin/products/${id}`, { method: "DELETE" });
      toast.success("Instrument deleted.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete instrument.");
    }
  };

  const updateOrderStatus = async (id: string, orderStatus: string) => {
    try {
      await apiFetch(`/api/admin/orders/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ orderStatus }),
      });
      toast.success("Order status updated.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update order status.");
      throw err;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <h1 className="font-editorial text-[34px] leading-none text-[var(--ink)]">Music Store</h1>
          <SubTabBar
            value={subTab}
            onChange={setSubTab}
            label="Store management tabs"
            items={[
              { id: "products", label: "Inventory", count: products.length },
              { id: "orders", label: "Orders", count: orders.length },
            ]}
          />
        </div>

        {subTab === "products" && (
          <button
            type="button"
            onClick={() => {
              setDraft(emptyProductDraft());
              setSheetOpen(true);
            }}
            className="btn-primary !min-h-10 !py-2"
          >
            <Plus className="h-4 w-4" />
            Add Instrument
          </button>
        )}
      </div>

      {subTab === "products" ? (
        <div className="space-y-4">
          <AdminSearchBar
            id="admin-prod-search"
            search={prodSearch}
            onSearch={setProdSearch}
            placeholder="Search instruments by name…"
            filterLabel="Filter by category"
            filterValue={prodCatFilter}
            onFilterChange={setProdCatFilter}
            filterOptions={[
              { value: "all", label: "All categories" },
              ...PRODUCT_CATEGORIES.map((c) => ({ value: c.slug, label: c.label })),
            ]}
          />

          <QueryStateGuard
            isLoading={productsLoading}
            isError={productsError}
            onRetry={onRetry}
            label="store inventory"
          >
            <div className="overflow-x-auto rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
              <table className="w-full text-left text-[13.5px]">
                <thead className="bg-[var(--canvas)] border-b border-[var(--line)] text-[12px] font-medium text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3.5 px-5">Instrument</th>
                    <th className="py-3.5 px-4 text-right">NGN / USD</th>
                    <th className="py-3.5 px-4">Stock</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-[var(--ink-muted)]">
                        {prodSearch || prodCatFilter !== "all"
                          ? "No instruments match your filter."
                          : "No instruments in catalogue yet."}
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <div className="h-11 w-16 rounded-lg overflow-hidden bg-[var(--stage)] border border-[var(--line)] shrink-0">
                              <ConservatoryImage
                                src={p.images[0] || "/images/accessories.jpg"}
                                alt={p.name}
                                className="h-full w-full object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="font-medium text-[var(--ink)]">{p.name}</div>
                              <div className="text-[12px] text-[var(--ink-muted)]">
                                {PRODUCT_CATEGORIES.find((c) => c.slug === p.category)?.label ??
                                  p.category}
                                {p.featured ? " · Featured" : ""}
                                {!p.active ? " · Hidden" : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-data whitespace-nowrap">
                          <div className="font-medium text-[var(--ink)]">
                            {formatMoney(p.priceNgn, "NGN")}
                          </div>
                          <div className="text-[12px] text-[var(--ink-muted)]">
                            {formatMoney(p.priceUsd, "USD")}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={p.stock <= 0}
                              onClick={() => void adjustStock(p, -1)}
                              aria-label={`Decrease stock for ${p.name}`}
                              className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 cursor-pointer"
                            >
                              -
                            </button>
                            <span className="font-data w-8 text-center font-medium text-[var(--ink)]">
                              {p.stock}
                            </span>
                            <button
                              type="button"
                              onClick={() => void adjustStock(p, 1)}
                              aria-label={`Increase stock for ${p.name}`}
                              className="grid h-8 w-8 place-items-center rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDraft(draftFromProduct(p));
                                setSheetOpen(true);
                              }}
                              className="inline-flex items-center gap-1 min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <ConfirmDeleteButton
                              ariaLabel={`Delete ${p.name}`}
                              onConfirm={() => deleteProduct(p.id)}
                            />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </QueryStateGuard>
        </div>
      ) : (
        <div className="space-y-4">
          <AdminSearchBar
            id="admin-order-search"
            search={orderSearch}
            onSearch={setOrderSearch}
            placeholder="Search orders by customer, email, or reference…"
            filterLabel="Filter by order status"
            filterValue={orderStatusFilter}
            onFilterChange={setOrderStatusFilter}
            filterOptions={[
              { value: "all", label: "All statuses" },
              ...ORDER_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") })),
            ]}
          />

          <QueryStateGuard
            isLoading={ordersLoading}
            isError={ordersError}
            onRetry={onRetry}
            label="store orders"
          >
            <div className="overflow-x-auto rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[var(--canvas)] border-b border-[var(--line)] text-[12px] font-medium text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3.5 px-5">Order</th>
                    <th className="py-3.5 px-4">Items &amp; Destination</th>
                    <th className="py-3.5 px-4 text-right">Total</th>
                    <th className="py-3.5 px-4">Payment</th>
                    <th className="py-3.5 px-5">Fulfilment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[var(--ink-muted)]">
                        {orderSearch || orderStatusFilter !== "all"
                          ? "No orders match your filter."
                          : "No store orders placed yet."}
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-4 px-5">
                          <div className="font-medium text-[var(--ink)]">{o.customerName}</div>
                          <div className="text-[12px] text-[var(--ink-muted)]">{o.email}</div>
                          <div className="font-data text-[11px] text-[var(--ink-muted)] mt-0.5">
                            {o.reference}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="text-[var(--ink)]">
                            {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                          </div>
                          <div className="text-[12px] text-[var(--ink-muted)]">
                            {o.city}, {o.country} ({o.shippingZone})
                          </div>
                        </td>
                        <td className="py-4 px-4 text-right font-data font-medium text-[var(--ink)] whitespace-nowrap">
                          {formatMoney(o.total, o.currency as Currency)}
                        </td>
                        <td className="py-4 px-4">
                          <StatusPill value={o.paymentStatus} />
                        </td>
                        <td className="py-4 px-5">
                          <SafeStatusSelect
                            ariaLabel={`Fulfilment status for order ${o.reference}`}
                            value={o.orderStatus}
                            options={ORDER_STATUSES.map((s) => ({
                              value: s,
                              label: s.replace(/_/g, " "),
                            }))}
                            onSave={(next) => updateOrderStatus(o.id, next)}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </QueryStateGuard>
        </div>
      )}

      {/* Create / Edit Product Sheet (keyboard-accessible upload + real specs editor) */}
      <SlideOverSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        eyebrow="Instrument Catalogue"
        title={draft.id ? "Edit Instrument" : "Add Instrument"}
        footer={
          <>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              className="btn-secondary !min-h-10 !py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-product-form"
              disabled={saving || uploading}
              className="btn-primary !min-h-10 !py-2"
            >
              {saving ? "Saving…" : draft.id ? "Save Changes" : "Add to Store"}
            </button>
          </>
        }
      >
        <form id="admin-product-form" onSubmit={(e) => void saveProduct(e)} className="space-y-4">
          <label className="block space-y-1.5 text-[13px] font-medium">
            Instrument Name *
            <input
              required
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="e.g. Yamaha P-145 88-Key Digital Piano"
              className="conservatory-input"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-[13px] font-medium">
              Category *
              <select
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                className="conservatory-input"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5 text-[13px] font-medium">
              Stock Quantity *
              <input
                required
                type="number"
                min={0}
                value={draft.stock}
                onChange={(e) => setDraft({ ...draft, stock: Number(e.target.value) })}
                className="conservatory-input font-data"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-[13px] font-medium">
              Price (NGN) *
              <input
                required
                type="number"
                min={0}
                value={draft.priceNgn}
                onChange={(e) => setDraft({ ...draft, priceNgn: Number(e.target.value) })}
                className="conservatory-input font-data"
              />
            </label>
            <label className="block space-y-1.5 text-[13px] font-medium">
              Price (USD) *
              <input
                required
                type="number"
                min={0}
                value={draft.priceUsd}
                onChange={(e) => setDraft({ ...draft, priceUsd: Number(e.target.value) })}
                className="conservatory-input font-data"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-[13px] font-medium">
            Description *
            <textarea
              required
              rows={3}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              className="conservatory-input"
            />
          </label>

          <label className="block space-y-1.5 text-[13px] font-medium">
            Technical Specifications (Key: Value per line)
            <textarea
              rows={4}
              value={draft.specsText}
              onChange={(e) => setDraft({ ...draft, specsText: e.target.value })}
              placeholder="Keys: 88 Weighted Hammer Action&#10;Condition: Brand New · Technician Inspected"
              className="conservatory-input font-data !text-[12.5px]"
            />
          </label>

          <div className="space-y-2">
            <label className="block space-y-1.5 text-[13px] font-medium">
              Image URL
              <input
                value={draft.imageUrl}
                onChange={(e) => setDraft({ ...draft, imageUrl: e.target.value })}
                className="conservatory-input font-data !text-[12.5px]"
              />
            </label>
            <label
              htmlFor="admin-product-image-upload"
              className="inline-flex items-center gap-2 min-h-10 rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--canvas)] px-3.5 py-2 text-[13px] font-medium text-[var(--ink-2)] hover:border-[var(--accent)] cursor-pointer focus-within:outline-2 focus-within:outline-[var(--accent)] focus-within:outline-offset-2"
            >
              <Upload className="h-4 w-4 text-[var(--accent)]" />
              <span>{uploading ? "Uploading image…" : "Upload product photo (JPG/PNG/WebP)"}</span>
              <input
                id="admin-product-image-upload"
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImageUpload(f);
                }}
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-[13px] font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={draft.featured}
                onChange={(e) => setDraft({ ...draft, featured: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Featured spotlight
            </label>
            <label className="inline-flex items-center gap-2 text-[13px] font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              Visible in store
            </label>
          </div>
        </form>
      </SlideOverSheet>
    </div>
  );
}
