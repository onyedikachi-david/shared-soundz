import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Minus, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, SHIPPING_ZONES } from "@shared-soundz/core";
import { ConservatoryImage, SlideOverSheet } from "@/components/StudioPrimitives.tsx";
import { Select } from "@/components/Select.tsx";
import type { ProductDto } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";

type SortMode = "featured" | "price-asc" | "price-desc" | "in-stock";

export function StorePage() {
  const { bootstrap, bootstrapLoading, bootstrapError, refetchBootstrap, currency, addToCart } =
    useApp();
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortMode>("featured");
  const [inspectProduct, setInspectProduct] = useState<ProductDto | null>(null);
  const [sheetQty, setSheetQty] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const addedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current !== null) window.clearTimeout(addedTimerRef.current);
    };
  }, []);

  const openInspect = (prod: ProductDto) => {
    setInspectProduct(prod);
    setSheetQty(1);
    setActiveImageIdx(0);
  };

  const handleAddToBag = (prod: ProductDto, qty = 1) => {
    addToCart(prod, qty);
    setJustAddedId(prod.id);
    if (addedTimerRef.current !== null) window.clearTimeout(addedTimerRef.current);
    addedTimerRef.current = window.setTimeout(() => {
      addedTimerRef.current = null;
      setJustAddedId(null);
    }, 1150);
    toast.success(`Added ${qty > 1 ? `${qty} × ` : ""}"${prod.name}" to your bag`);
  };

  const products = bootstrap?.products ?? [];
  const categories = bootstrap?.categories ?? [];

  const showSpotlight =
    !bootstrapLoading && category === "all" && !search.trim() && sortBy === "featured" && products[0];
  const spotlightProduct = showSpotlight ? products[0] : null;

  const filtered = useMemo(() => {
    const list = products.filter((p) => {
      if (spotlightProduct && p.id === spotlightProduct.id) return false;
      if (category !== "all" && p.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });

    const priceOf = (p: ProductDto) => (currency === "USD" ? p.priceUsd : p.priceNgn);
    if (sortBy === "price-asc") return [...list].sort((a, b) => priceOf(a) - priceOf(b));
    if (sortBy === "price-desc") return [...list].sort((a, b) => priceOf(b) - priceOf(a));
    if (sortBy === "in-stock") return [...list].sort((a, b) => b.stock - a.stock);
    return list;
  }, [products, spotlightProduct, category, search, sortBy, currency]);

  const clearFilters = () => {
    setCategory("all");
    setSearch("");
    setSortBy("featured");
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 py-10 md:py-14 space-y-10">
      {/* Calm Conservatory Store Header */}
      <section className="flex flex-wrap items-end justify-between gap-6 pb-6 border-b border-[var(--line)]">
        <div className="space-y-2.5 max-w-2xl">
          <p className="text-[13.5px] font-medium text-[var(--brass)]">
            Shared Soundz Music Store · Technician Inspected
          </p>
          <h1 className="font-editorial text-[clamp(36px,4.5vw,56px)] leading-[1.08] text-[var(--ink)]">
            Musical Instruments
          </h1>
          <p className="text-[15.5px] text-[var(--ink-muted)] leading-relaxed">
            Digital pianos, upright acoustics, violins, guitars, stands, and accessories inspected
            before delivery across Lagos, Nationwide Nigeria, and worldwide via DHL.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-initial">
            <label htmlFor="store-search" className="sr-only">
              Search instruments
            </label>
            <Search
              aria-hidden="true"
              className="h-4 w-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              id="store-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search instruments…"
              className="conservatory-input !rounded-full !pl-10 !pr-9 w-full sm:w-64"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="shrink-0">
            <label htmlFor="store-sort" className="sr-only">
              Sort instruments
            </label>
            <Select
              id="store-sort"
              ariaLabel="Sort instruments"
              value={sortBy}
              onChange={(next) => setSortBy(next as SortMode)}
              shape="pill"
              align="end"
              minMenuWidth={200}
              className="!w-auto !py-2.5 !pl-4 !pr-3.5"
              options={[
                { value: "featured", label: "Sort: Featured" },
                { value: "price-asc", label: "Price: Low to High" },
                { value: "price-desc", label: "Price: High to Low" },
                { value: "in-stock", label: "Availability" },
              ]}
            />
          </div>
        </div>
      </section>

      {/* Flagship Spotlight (excluded from grid below to prevent duplication) */}
      {spotlightProduct && (
        <section className="rounded-2xl bg-[var(--stage)] text-[var(--ink-on-dark)] grid grid-cols-1 lg:grid-cols-12 overflow-hidden border border-[var(--line-strong)]">
          <div className="lg:col-span-7 relative bg-black">
            <ConservatoryImage
              src={spotlightProduct.images[0] || "/images/digital-piano.jpg"}
              alt={spotlightProduct.name}
              loading="eager"
              width={1344}
              height={756}
              className="w-full h-full min-h-[260px] max-h-[400px] object-cover block"
            />
          </div>
          <div className="lg:col-span-5 p-7 md:p-9 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <p className="text-[12.5px] font-medium text-[var(--champagne)]">
                Featured Instrument · Faculty Pick
              </p>
              <h2 className="font-editorial text-[clamp(26px,2.8vw,36px)] leading-[1.12] text-white">
                {spotlightProduct.name}
              </h2>
              <p className="text-[14.5px] text-[var(--ink-on-dark-muted)] leading-relaxed">
                {spotlightProduct.description}
              </p>
            </div>
            <div className="pt-4 border-t border-[var(--line-dark)] flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-data text-[24px] font-medium text-white">
                  {formatMoney(
                    currency === "USD" ? spotlightProduct.priceUsd : spotlightProduct.priceNgn,
                    currency,
                  )}
                </div>
                <div className="text-[12.5px] text-[var(--ink-on-dark-muted)]">
                  {spotlightProduct.stock > 0
                    ? `${spotlightProduct.stock} ready for dispatch`
                    : "Out of stock"}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openInspect(spotlightProduct)}
                  className="inline-flex items-center justify-center min-h-10 rounded-full border border-white/25 px-4 py-2 text-[13px] font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Specs
                </button>
                <button
                  type="button"
                  disabled={spotlightProduct.stock <= 0}
                  onClick={() => handleAddToBag(spotlightProduct)}
                  className="btn-on-dark !min-h-10 !py-2 !px-5"
                >
                  {justAddedId === spotlightProduct.id ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Added
                    </>
                  ) : (
                    <>
                      Add to Bag
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Wrapped Category Filter Bar (zero mid-word horizontal clipping) */}
      <div
        role="group"
        aria-label="Filter instruments by category"
        className="flex flex-wrap items-center gap-2 pb-4 border-b border-[var(--line)]"
      >
        <button
          type="button"
          aria-pressed={category === "all"}
          onClick={() => setCategory("all")}
          className={`rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors cursor-pointer ${
            category === "all"
              ? "bg-[var(--stage)] text-[var(--ink-on-dark)]"
              : "bg-[var(--surface)] border border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--ink)]"
          }`}
        >
          All ({products.length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat.slug}
            type="button"
            aria-pressed={category === cat.slug}
            onClick={() => setCategory(cat.slug)}
            className={`rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors cursor-pointer ${
              category === cat.slug
                ? "bg-[var(--stage)] text-[var(--ink-on-dark)]"
                : "bg-[var(--surface)] border border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--ink)]"
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Product Grid */}
      {bootstrapError ? (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-[14.5px] text-[var(--ink-2)]">
            Unable to load instruments right now.
          </p>
          <button type="button" onClick={refetchBootstrap} className="btn-secondary">
            Try again
          </button>
        </div>
      ) : bootstrapLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((k) => (
            <div key={k} className="space-y-3">
              <div className="w-full aspect-[16/10] rounded-xl bg-[var(--surface-subtle)]" />
              <div className="h-4 w-28 bg-[var(--surface-subtle)] rounded" />
              <div className="h-6 w-3/4 bg-[var(--surface-subtle)] rounded" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <h2 className="font-editorial text-[26px] text-[var(--ink)]">
            No instruments match your filter
          </h2>
          <p className="text-[14.5px] text-[var(--ink-muted)]">
            Try clearing your search term or viewing all categories.
          </p>
          <button type="button" onClick={clearFilters} className="btn-secondary mt-2">
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10 pb-8">
          {filtered.map((prod) => (
            <article
              key={prod.id}
              className="flex flex-col justify-between space-y-4 pb-6 border-b border-[var(--line)]"
            >
              <div className="space-y-3.5">
                <button
                  type="button"
                  onClick={() => openInspect(prod)}
                  className="block w-full rounded-xl overflow-hidden bg-[var(--stage)] border border-[var(--line)] cursor-pointer text-left"
                >
                  <ConservatoryImage
                    src={prod.images[0] || "/images/accessories.jpg"}
                    alt={prod.name}
                    width={1344}
                    height={756}
                    className="w-full aspect-[16/10] object-cover block"
                  />
                </button>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-[var(--brass)]">
                      {categories.find((c) => c.slug === prod.category)?.label ?? prod.category}
                    </span>
                    <span
                      className={`font-data ${
                        prod.stock === 0
                          ? "text-[var(--status-danger)]"
                          : prod.stock <= 2
                            ? "text-[var(--status-warn)] font-medium"
                            : "text-[var(--ink-muted)]"
                      }`}
                    >
                      {prod.stock === 0
                        ? "Sold out"
                        : prod.stock <= 2
                          ? `Only ${prod.stock} left`
                          : `${prod.stock} in stock`}
                    </span>
                  </div>

                  <h2 className="font-editorial text-[22px] leading-snug text-[var(--ink)]">
                    <button
                      type="button"
                      onClick={() => openInspect(prod)}
                      className="text-left hover:text-[var(--accent)] transition-colors cursor-pointer"
                    >
                      {prod.name}
                    </button>
                  </h2>

                  <p className="text-[14px] text-[var(--ink-muted)] line-clamp-2 leading-relaxed">
                    {prod.description}
                  </p>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <div>
                  <div className="font-data text-[19px] font-medium text-[var(--ink)]">
                    {formatMoney(currency === "USD" ? prod.priceUsd : prod.priceNgn, currency)}
                  </div>
                  <div className="font-data text-[12px] text-[var(--ink-muted)]">
                    {currency === "USD"
                      ? formatMoney(prod.priceNgn, "NGN")
                      : formatMoney(prod.priceUsd, "USD")}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openInspect(prod)}
                    className="btn-secondary !min-h-10 !px-3.5 !py-2 !text-[13px]"
                  >
                    Specs
                  </button>
                  <button
                    type="button"
                    disabled={prod.stock <= 0}
                    onClick={() => handleAddToBag(prod)}
                    className={`inline-flex items-center gap-1.5 min-h-10 rounded-full px-4 py-2 text-[13px] font-medium disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap ${
                      justAddedId === prod.id
                        ? "bg-[var(--status-ok)] text-white"
                        : "bg-[var(--accent)] text-[var(--ink-on-dark)] hover:bg-[var(--accent-hover)]"
                    }`}
                  >
                    {justAddedId === prod.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Added
                      </>
                    ) : (
                      "Add to Bag"
                    )}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Slide-Over Specifications Sheet with Quantity Picker & Gallery */}
      <SlideOverSheet
        open={Boolean(inspectProduct)}
        onClose={() => setInspectProduct(null)}
        eyebrow="Instrument Specifications"
        title={inspectProduct?.name ?? ""}
        subtitle={
          inspectProduct
            ? `${formatMoney(
                currency === "USD" ? inspectProduct.priceUsd : inspectProduct.priceNgn,
                currency,
              )} · ${
                inspectProduct.stock > 0
                  ? `${inspectProduct.stock} ready for dispatch`
                  : "Out of stock"
              }`
            : undefined
        }
        footer={
          inspectProduct ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              {inspectProduct.stock > 0 && (
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--canvas)] px-2 py-1">
                  <button
                    type="button"
                    disabled={sheetQty <= 1}
                    onClick={() => setSheetQty((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-subtle)] disabled:opacity-35 cursor-pointer"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="font-data w-6 text-center text-[13.5px] font-medium">
                    {sheetQty}
                  </span>
                  <button
                    type="button"
                    disabled={sheetQty >= inspectProduct.stock}
                    onClick={() => setSheetQty((q) => Math.min(inspectProduct.stock, q + 1))}
                    aria-label="Increase quantity"
                    className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface-subtle)] disabled:opacity-35 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setInspectProduct(null)}
                  className="btn-secondary !min-h-10 !py-2 !px-4"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={inspectProduct.stock <= 0}
                  onClick={() => {
                    handleAddToBag(inspectProduct, sheetQty);
                    setInspectProduct(null);
                  }}
                  className="btn-primary !min-h-10 !py-2 !px-5"
                >
                  Add {sheetQty > 1 ? `(${sheetQty})` : ""} to Bag
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {inspectProduct && (
          <div className="space-y-6">
            <div className="space-y-2.5">
              <div className="rounded-xl overflow-hidden border border-[var(--line)] bg-[var(--stage)]">
                <ConservatoryImage
                  src={inspectProduct.images[activeImageIdx] || inspectProduct.images[0] || "/images/accessories.jpg"}
                  alt={inspectProduct.name}
                  width={1344}
                  height={756}
                  className="w-full aspect-[16/10] object-cover block"
                />
              </div>
              {inspectProduct.images.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto">
                  {inspectProduct.images.map((img, i) => (
                    <button
                      key={`${img}-${i}`}
                      type="button"
                      onClick={() => setActiveImageIdx(i)}
                      aria-label={`View image ${i + 1}`}
                      className={`h-14 w-20 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                        activeImageIdx === i ? "border-[var(--accent)]" : "border-transparent opacity-70"
                      }`}
                    >
                      <ConservatoryImage
                        src={img}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <p className="text-[14.5px] text-[var(--ink-2)] leading-relaxed">
              {inspectProduct.description}
            </p>

            {Object.keys(inspectProduct.specifications).length > 0 && (
              <div className="space-y-2">
                <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                  Technical Specifications
                </h3>
                <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[13.5px]">
                  {Object.entries(inspectProduct.specifications).map(([k, v]) => (
                    <div key={k} className="py-2.5 flex justify-between gap-4">
                      <dt className="font-medium text-[var(--ink)]">{k}</dt>
                      <dd className="text-[var(--ink-muted)] text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-[13px] font-semibold text-[var(--ink)]">Delivery Estimates</h3>
              <div className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[13px]">
                {SHIPPING_ZONES.map((z) => (
                  <div key={z.id} className="py-2.5 flex justify-between gap-3">
                    <span className="text-[var(--ink-2)]">
                      {z.label}{" "}
                      <span className="text-[var(--ink-muted)]">({z.eta})</span>
                    </span>
                    <span className="font-data font-medium text-[var(--ink)] shrink-0">
                      {z.feeNgn === 0
                        ? "Free"
                        : formatMoney(currency === "USD" ? z.feeUsd : z.feeNgn, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-[13px] text-[var(--accent)] bg-[var(--accent-soft)] p-3.5 rounded-xl">
              <Check className="h-4 w-4 shrink-0 mt-0.5" />
              <span>Every instrument undergoes pre-dispatch acoustic and action inspection.</span>
            </div>
          </div>
        )}
      </SlideOverSheet>
    </div>
  );
}
