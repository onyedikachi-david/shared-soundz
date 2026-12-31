import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CreditCard, Minus, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, SHIPPING_ZONES, type Currency } from "@shared-soundz/core";
import {
  apiFetch,
  type OrderResponse,
  type PaymentVerifyResponse,
} from "@/lib/api.ts";
import { PageHero } from "@/components/Paper.tsx";
import { AppLink, ConservatoryImage } from "@/components/StudioPrimitives.tsx";
import { useApp } from "@/lib/context.tsx";

export function CartCheckoutPage() {
  const {
    cart,
    bootstrap,
    currency,
    setCurrency,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    user,
    refetchBootstrap,
  } = useApp();

  const [customerName, setCustomerName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [country, setCountry] = useState(user?.country ?? "");
  const queryParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const returnReference = queryParams.get("reference") || "";
  const returnCheckoutState = queryParams.get("checkout") || "";

  const [shippingZone, setShippingZone] = useState<string>(() =>
    currency === "USD" ? "international" : "lagos",
  );
  const [shippingTouched, setShippingTouched] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<OrderResponse | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<{
    reference: string;
    total: number;
    currency: Currency;
    email: string;
    shippingLabel: string;
    shippingEta: string;
  } | null>(null);
  const [returnNotice, setReturnNotice] = useState<{
    tone: "pending" | "cancelled" | "failed";
    reference: string;
    message: string;
  } | null>(null);

  // Hydrate customer details when auth loads asynchronously
  const hydratedUserRef = useRef(false);
  useEffect(() => {
    if (!user || hydratedUserRef.current) return;
    hydratedUserRef.current = true;
    setCustomerName((v) => v || user.name || "");
    setEmail((v) => v || user.email || "");
    setPhone((v) => v || user.phone || "");
    setCountry((v) => v || user.country || "");
  }, [user]);

  // Suggest appropriate shipping zone when country changes (unless user explicitly picked one)
  useEffect(() => {
    if (shippingTouched) return;
    const c = country.trim().toLowerCase();
    if (!c) return;
    if (c === "nigeria" || c === "ng") {
      if (city.trim().toLowerCase() === "lagos") setShippingZone("lagos");
      else setShippingZone("nigeria");
    } else {
      setShippingZone("international");
    }
  }, [country, city, shippingTouched]);

  // Reconcile return from hosted Bachs checkout (?reference=...&checkout=success|cancelled)
  const returnHandledRef = useRef(false);
  useEffect(() => {
    if (!returnReference || returnHandledRef.current) return;
    returnHandledRef.current = true;

    if (returnCheckoutState === "cancelled") {
      setReturnNotice({
        tone: "cancelled",
        reference: returnReference,
        message:
          "Checkout was cancelled before payment completed. Your bag items are still saved so you can try again.",
      });
      return;
    }

    if (returnCheckoutState === "success") {
      void verifyReturnedReference(returnReference);
    }
  }, [returnReference, returnCheckoutState]);

  const verifyReturnedReference = async (reference: string) => {
    setVerifying(true);
    try {
      const res = await fetch("/api/payments/verify", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reference }),
      });
      const data = (await res.json().catch(() => ({}))) as PaymentVerifyResponse;
      if (res.ok && data.ok && data.status === "paid") {
        setReturnNotice(null);
        setConfirmedReceipt({
          reference: data.reference,
          total: data.amount ?? 0,
          currency: data.currency ?? currency,
          email: data.details?.email || email,
          shippingLabel: data.details?.shippingLabel || zone.label,
          shippingEta: data.details?.shippingEta || zone.eta,
        });
        clearCart();
        refetchBootstrap();
        toast.success("Payment verified. Order confirmation email sent.");
        return;
      }
      if (res.status === 202 || data.status === "pending") {
        setReturnNotice({
          tone: "pending",
          reference,
          message:
            data.error ||
            "Your payment is still being confirmed. Check again in a few seconds.",
        });
        return;
      }
      setReturnNotice({
        tone: "failed",
        reference,
        message: data.error || "Payment verification failed. Your order remains unpaid.",
      });
    } catch (err) {
      setReturnNotice({
        tone: "pending",
        reference,
        message:
          err instanceof Error
            ? err.message
            : "Could not verify payment status right now. Please try checking again.",
      });
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (pendingOrder || confirmedReceipt || returnNotice) {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
      window.scrollTo({ top: 0, behavior });
    }
  }, [pendingOrder, confirmedReceipt, returnNotice]);

  const zone = SHIPPING_ZONES.find((z) => z.id === shippingZone) ?? SHIPPING_ZONES[0];
  const subtotal = cart.reduce(
    (sum, item) => sum + (currency === "USD" ? item.priceUsd : item.priceNgn) * item.quantity,
    0,
  );
  const shippingFee = currency === "USD" ? zone.feeUsd : zone.feeNgn;
  const total = subtotal + shippingFee;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<OrderResponse>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          customerName,
          email,
          phone,
          address,
          city,
          state,
          country,
          shippingZone,
          currency,
          items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        }),
      });
      setPendingOrder(res);
      if (res.payment.checkoutUrl) {
        window.location.href = res.payment.checkoutUrl;
      } else {
        toast.info("Order saved. Complete payment below to confirm dispatch.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create order.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPayment = async (outcome: "paid" | "failed") => {
    if (!pendingOrder) return;
    setVerifying(true);
    try {
      const res = await apiFetch<PaymentVerifyResponse>("/api/payments/verify", {
        method: "POST",
        body: JSON.stringify({
          reference: pendingOrder.reference,
          sandboxOutcome: outcome,
        }),
      });
      if (res.ok && res.status === "paid") {
        setConfirmedReceipt({
          reference: res.reference,
          total: res.amount ?? pendingOrder.total,
          currency: res.currency ?? pendingOrder.currency,
          email: res.details?.email || email,
          shippingLabel: res.details?.shippingLabel || zone.label,
          shippingEta: res.details?.shippingEta || zone.eta,
        });
        clearCart();
        refetchBootstrap();
        toast.success("Payment verified. Order confirmation email sent.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Payment verification failed.");
    } finally {
      setVerifying(false);
    }
  };

  if (confirmedReceipt) {
    return (
      <>
        <PageHero
          compact
          tone="pear"
          title="Order placed. Thank you."
          lead="Payment received."
        />
        <div className="wrap-page py-14 md:py-20">
        <div className="card max-w-3xl p-7 md:p-10 space-y-6">
          <p className="text-[15px] text-[var(--ink-muted)] leading-relaxed">
            Order reference{" "}
            <strong className="font-data text-[var(--ink)]">{confirmedReceipt.reference}</strong>.
            Our technicians are inspecting your instruments and an email receipt has been sent to{" "}
            <strong className="text-[var(--ink)]">{confirmedReceipt.email}</strong>.
          </p>
          <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[15.5px]">
            <div className="py-3 flex justify-between">
              <dt className="text-[var(--ink-muted)]">Total Paid</dt>
              <dd className="font-data font-medium text-[var(--ink)]">
                {formatMoney(confirmedReceipt.total, confirmedReceipt.currency)}
              </dd>
            </div>
            <div className="py-3 flex justify-between">
              <dt className="text-[var(--ink-muted)]">Delivery Method</dt>
              <dd className="text-[var(--ink)]">
                {confirmedReceipt.shippingLabel} ({confirmedReceipt.shippingEta})
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-3 pt-1">
            <AppLink to="/store" className="btn-primary">
              Continue Shopping
            </AppLink>
            {user ? (
              <AppLink to="/account" className="btn-secondary">
                View in My Studio
              </AppLink>
            ) : (
              <AppLink to="/login" className="btn-secondary">
                Create Account to Track Orders
              </AppLink>
            )}
          </div>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
      <PageHero
        compact
        tone="sugar"
        title="Your bag"
        actions={
          <AppLink to="/store" className="textlink">
            Keep shopping
          </AppLink>
        }
      />
      <div className="wrap-page py-14 md:py-20">
      {returnNotice ? (
        <div className="max-w-2xl mx-auto card p-8 space-y-5">
          <div className="inline-flex items-center gap-2 text-[14.5px] font-medium text-[var(--status-warn)]">
            <ShieldAlert className="h-4 w-4" />
            {returnNotice.tone === "pending"
              ? "Confirming Payment"
              : returnNotice.tone === "cancelled"
                ? "Checkout Cancelled"
                : "Payment Not Confirmed"}
          </div>
          <h2 className="font-editorial text-[28px] leading-snug text-[var(--ink)]">
            {returnNotice.tone === "pending"
              ? "Waiting for payment confirmation"
              : "Your order is still unpaid"}
          </h2>
          <p className="text-[16px] text-[var(--ink-muted)] leading-relaxed">
            Order Reference:{" "}
            <strong className="font-data text-[var(--ink)]">{returnNotice.reference}</strong>.{" "}
            {returnNotice.message}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            {returnNotice.tone === "pending" && (
              <button
                type="button"
                disabled={verifying}
                onClick={() => void verifyReturnedReference(returnNotice.reference)}
                className="btn-primary"
              >
                {verifying ? "Checking…" : "Check Payment Status"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setReturnNotice(null);
                window.history.replaceState({}, "", "/store/cart");
              }}
              className="btn-secondary"
            >
              Return to Bag
            </button>
          </div>
        </div>
      ) : pendingOrder ? (
        <div className="max-w-2xl mx-auto card p-8 space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex items-center gap-2 text-[14.5px] font-medium text-[var(--status-warn)]">
              <ShieldAlert className="h-4 w-4" />
              Awaiting Payment Verification
            </div>
            <button
              type="button"
              disabled={verifying}
              onClick={() => setPendingOrder(null)}
              className="inline-flex items-center gap-1.5 text-[14.5px] font-medium text-[var(--ink-2)] hover:text-[var(--accent)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Edit order details
            </button>
          </div>

          <h2 className="font-editorial text-[28px] leading-snug text-[var(--ink)]">
            Complete payment of {formatMoney(pendingOrder.total, pendingOrder.currency)}
          </h2>
          <p className="text-[16px] text-[var(--ink-muted)] leading-relaxed">
            Order Reference:{" "}
            <strong className="font-data text-[var(--ink)]">{pendingOrder.reference}</strong>.
            Complete payment below to confirm dispatch and reserve stock.
          </p>

          {pendingOrder.payment.mode === "sandbox" && (
            <div className="rounded-xl bg-[var(--brass-soft)] border border-[var(--brass)]/25 p-3.5 text-[14.5px] text-[var(--ink-2)]">
              Test payment mode is currently active on this server. Confirm below to complete your
              order.
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleVerifyPayment("paid")}
              className="btn-primary"
            >
              <CreditCard className="h-4 w-4" />
              {verifying
                ? "Verifying…"
                : `Pay ${formatMoney(pendingOrder.total, pendingOrder.currency)} Now`}
            </button>
            {import.meta.env.DEV && pendingOrder.payment.mode === "sandbox" && (
              <button
                type="button"
                disabled={verifying}
                onClick={() => void handleVerifyPayment("failed")}
                className="btn-secondary"
              >
                Simulate Failed Payment (Dev)
              </button>
            )}
          </div>
        </div>
      ) : cart.length === 0 ? (
        <div className="py-16 text-center space-y-4 card">
          <h2 className="font-editorial text-[28px] text-[var(--ink)]">Your bag is empty</h2>
          <p className="text-[16px] text-[var(--ink-muted)]">
            Explore digital pianos, upright acoustics, violins, guitars, stands, and accessories.
          </p>
          <AppLink to="/store" className="btn-primary mt-2">
            Browse Musical Instruments
          </AppLink>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleCheckout(e)}
          className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-12 xl:gap-20 items-start"
        >
          <div className="min-w-0 space-y-16">
            <section className="space-y-4">
              <h2 className="h-block">
                What you are buying
              </h2>
              <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
                {cart.map((item) => {
                  const atMax = item.quantity >= item.stock;
                  return (
                    <div key={item.productId} className="py-4 flex items-center gap-4">
                      <div className="h-16 w-24 rounded-lg overflow-hidden bg-[var(--stage)] border border-[var(--line)] shrink-0">
                        <ConservatoryImage
                          src={item.image}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-medium text-[15px] text-[var(--ink)] truncate">
                          {item.name}
                        </div>
                        <div className="font-data text-[14.5px] text-[var(--ink-muted)]">
                          {formatMoney(
                            currency === "USD" ? item.priceUsd : item.priceNgn,
                            currency,
                          )}{" "}
                          each
                          {atMax && (
                            <span className="ml-2 font-sans text-[14px] text-[var(--status-warn)]">
                              (Max stock: {item.stock})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                          aria-label={`Decrease quantity of ${item.name}`}
                          className="grid h-9 w-9 place-items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                        >
                          <Minus className="h-3.5 w-3.5" strokeWidth={2} />
                        </button>
                        <span className="font-data w-7 text-center text-[15.5px] font-medium">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={atMax}
                          title={atMax ? "Maximum available stock reached" : undefined}
                          onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                          aria-label={`Increase quantity of ${item.name}`}
                          className="grid h-9 w-9 place-items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const removed = item;
                            const prod = bootstrap?.products.find(
                              (p) => p.id === removed.productId,
                            );
                            removeFromCart(removed.productId);
                            toast(`Removed "${removed.name}"`, {
                              action: prod
                                ? {
                                    label: "Undo",
                                    onClick: () => addToCart(prod, removed.quantity),
                                  }
                                : undefined,
                            });
                          }}
                          aria-label={`Remove ${item.name} from bag`}
                          className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="space-y-5">
              <h2 className="h-block">
                Where should it go?
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
                  Full Name *
                  <input
                    required
                    autoComplete="name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Recipient full name"
                    className="conservatory-input"
                  />
                </label>
                <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
                  Email Address *
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="conservatory-input"
                  />
                </label>
                <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
                  Phone / WhatsApp *
                  <input
                    required
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 801 234 5678 or +44..."
                    className="conservatory-input"
                  />
                </label>
                <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
                  Country *
                  <input
                    required
                    autoComplete="country-name"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Nigeria, United Kingdom, USA…"
                    className="conservatory-input"
                  />
                </label>
                <label className="sm:col-span-2 space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
                  Street Address *
                  <input
                    required
                    autoComplete="street-address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="House number, street, apartment or estate"
                    className="conservatory-input"
                  />
                </label>
                <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
                  City *
                  <input
                    required
                    autoComplete="address-level2"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Lagos, Abuja, London"
                    className="conservatory-input"
                  />
                </label>
                <label className="space-y-1.5 text-[14.5px] font-medium text-[var(--ink)]">
                  State / Region *
                  <input
                    required
                    autoComplete="address-level1"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    placeholder="e.g. Lagos State, Greater London"
                    className="conservatory-input"
                  />
                </label>
              </div>

              <div className="pt-2 space-y-2.5">
                <div className="text-[14.5px] font-medium text-[var(--ink)]">
                  Delivery Method &amp; Shipping Fee
                </div>
                <div
                  role="radiogroup"
                  aria-label="Delivery method"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  {SHIPPING_ZONES.map((z) => {
                    const selected = shippingZone === z.id;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setShippingTouched(true);
                          setShippingZone(z.id);
                        }}
                        className="pick pick--tall !gap-1 w-full"
                      >
                        <div className="flex justify-between gap-3 w-full">
                          <span>{z.label}</span>
                          <span className="font-data shrink-0">
                            {z.feeNgn === 0
                              ? "Free"
                              : formatMoney(currency === "USD" ? z.feeUsd : z.feeNgn, currency)}
                          </span>
                        </div>
                        <div className="text-[15px] font-medium">{z.eta}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>

          <aside className="paper tone-pear px-7 py-11 space-y-6 lg:sticky lg:top-24">
            <div className="space-y-2">
              <h2 className="text-[20px] font-semibold">Total</h2>
              <p className="price-xl" aria-live="polite">
                {formatMoney(total, currency)}
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <div className="font-semibold mb-2">Pay in</div>
                <div role="radiogroup" aria-label="Billing currency" className="grid grid-cols-2 gap-3">
                  {(["NGN", "USD"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={currency === c}
                      onClick={() => setCurrency(c)}
                      className="pick !px-3"
                    >
                      {c === "NGN" ? "Naira" : "Dollars"}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[15px]">
                {currency === "NGN"
                  ? "Pay by card or Nigerian bank transfer."
                  : "Pay with an international debit or credit card."}
              </p>
            </div>

            <dl className="space-y-2 text-[16px]">
              <div className="flex justify-between gap-4">
                <dt>Instruments</dt>
                <dd className="font-data font-semibold">{formatMoney(subtotal, currency)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>{zone.label}</dt>
                <dd className="font-data font-semibold">
                  {shippingFee === 0 ? "Free" : formatMoney(shippingFee, currency)}
                </dd>
              </div>
            </dl>

            <button type="submit" disabled={submitting} className="btn-primary w-full">
              {submitting ? "Creating Order…" : "Proceed to Payment"}
            </button>
          </aside>
        </form>
      )}
      </div>
    </>
  );
}
