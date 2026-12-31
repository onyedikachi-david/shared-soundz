import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Minus, Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, SHIPPING_ZONES } from "@shared-soundz/core";
import { Collage, LoadError, PageHero } from "@/components/Paper.tsx";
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

  const priceOf = (p: ProductDto) =>
    formatMoney(currency === "USD" ? p.priceUsd : p.priceNgn, currency);

  return (
    <>
      <PageHero
        tone="sugar"
        title="Instruments, checked before they ship"
        lead="Pianos, violins, guitars and accessories, delivered in Nigeria and abroad."
        aside={
          spotlightProduct ? (
            <div className="relative">
              <Collage
                src={spotlightProduct.images[0] || "/images/digital-piano.jpg"}
                alt={spotlightProduct.name}
                mats={["pear", "coral"]}
              />
              <div className="paper tone-pear relative z-10 -mt-14 ml-auto mr-2 w-[min(100%,340px)] px-7 py-8 space-y-4">
                <h2 className="text-[20px] font-semibold leading-tight">{spotlightProduct.name}</h2>
                <p className="price-xl !text-[2.5rem]">{priceOf(spotlightProduct)}</p>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <button
                    type="button"
                    disabled={spotlightProduct.stock <= 0}
                    onClick={() => handleAddToBag(spotlightProduct)}
                    className="btn-primary"
                  >
                    {justAddedId === spotlightProduct.id ? "Added" : "Add to bag"}
                  </button>
                  <button
                    type="button"
                    onClick={() => openInspect(spotlightProduct)}
                    className="textlink"
                  >
                    Details
                  </button>
                </div>
              </div>
            </div>
          ) : undefined
        }
      />

      <div className="wrap-page py-14 md:py-20 space-y-12">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div role="group" aria-label="Show" className="flex flex-wrap gap-3">
            {[
              { slug: "all", label: "Everything" },
              ...categories.filter((c) => products.some((p) => p.category === c.slug)),
            ].map((cat) => (
              <button
                key={cat.slug}
                type="button"
                className="pick"
                aria-pressed={category === cat.slug}
                onClick={() => setCategory(cat.slug)}
              >
                {cat.label}
              </button>
            ))}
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
        </div>

        {bootstrapError ? (
          <LoadError what="the instruments" onRetry={refetchBootstrap} />
        ) : bootstrapLoading ? (
          <p role="status" className="text-[18px]">
            Loading instruments…
          </p>
        ) : filtered.length === 0 ? (
          <div className="space-y-4 py-10">
            <h2 className="h-block">Nothing matches that</h2>
            <button type="button" onClick={clearFilters} className="btn-secondary">
              Show everything
            </button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-16">
            {filtered.map((prod) => (
              <li key={prod.id} className="flex flex-col">
                <button
                  type="button"
                  onClick={() => openInspect(prod)}
                  aria-label={`Details of ${prod.name}`}
                  className="block w-full cursor-pointer"
                >
                  <span className="torn block aspect-[4/3]">
                    <ConservatoryImage
                      src={prod.images[0] || "/images/accessories.jpg"}
                      alt=""
                      width={1344}
                      height={756}
                    />
                  </span>
                </button>
                <h2 className="mt-6 text-[21px] font-semibold leading-tight">{prod.name}</h2>
                <p className="price-xl !text-[2rem] mt-3">{priceOf(prod)}</p>
                {prod.stock <= 2 && (
                  <p className="mt-2 text-[16px] font-semibold text-[var(--status-danger)]">
                    {prod.stock === 0 ? "Sold out" : `Only ${prod.stock} left`}
                  </p>
                )}
                <div className="mt-auto pt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
                  <button
                    type="button"
                    disabled={prod.stock <= 0}
                    onClick={() => handleAddToBag(prod)}
                    className="btn-secondary"
                  >
                    {justAddedId === prod.id ? "Added" : "Add to bag"}
                  </button>
                  <button type="button" onClick={() => openInspect(prod)} className="textlink">
                    Details
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Slide-Over Specifications Sheet with Quantity Picker & Gallery */}
      <SlideOverSheet
        open={Boolean(inspectProduct)}
        onClose={() => setInspectProduct(null)}
        eyebrow="Instrument details"
        title={inspectProduct?.name ?? ""}
        subtitle={
          inspectProduct
            ? `${formatMoney(
                currency === "USD" ? inspectProduct.priceUsd : inspectProduct.priceNgn,
                currency,
              )}, ${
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
                  <span className="font-data w-6 text-center text-[15px] font-medium">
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

            <p className="text-[16px] text-[var(--ink-2)] leading-relaxed">
              {inspectProduct.description}
            </p>

            {Object.keys(inspectProduct.specifications).length > 0 && (
              <div className="space-y-2">
                <h3 className="text-[14.5px] font-semibold text-[var(--ink)]">
                  Specifications
                </h3>
                <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[15px]">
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
              <h3 className="text-[14.5px] font-semibold text-[var(--ink)]">Delivery</h3>
              <div className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[14.5px]">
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

            <div className="flex items-start gap-2.5 text-[14.5px] text-[var(--accent)] bg-[var(--accent-soft)] p-3.5 rounded-xl">
              <Check className="h-4 w-4 shrink-0 mt-0.5" />
              <span>We inspect every instrument before it leaves us.</span>
            </div>
          </div>
        )}
      </SlideOverSheet>
    </>
  );
}
