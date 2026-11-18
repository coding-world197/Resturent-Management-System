import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useCart } from "@/lib/cart-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { useTheme } from "@/components/theme-provider";
import {
  ArrowLeft,
  Truck,
  CreditCard,
  Wallet,
  CheckCircle2,
  Lock,
  RefreshCw,
  AlertCircle,
  Crown,
  Sparkles,
  Tag,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { loadStripe } from "@stripe/stripe-js";
import { Elements } from "@stripe/react-stripe-js";
import StripePaymentSection from "@/components/stripe-payment-section";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
  "http://localhost:5000";

export const Route = createFileRoute("/checkout")({
  head: () => ({
    meta: [
      { title: "Checkout — Flamebox" },
      {
        name: "description",
        content: "Complete your Flamebox order — fast delivery, secure checkout.",
      },
      { property: "og:title", content: "Checkout — Flamebox" },
      {
        property: "og:description",
        content: "Complete your Flamebox order — fast delivery, secure checkout.",
      },
    ],
  }),
  component: CheckoutPage,
});

function CheckoutPage() {
  const { lines, subtotal, clear } = useCart();
  const navigate = useNavigate();
  const { theme } = useTheme();

  const [placed, setPlaced] = useState(false);
  const [payment, setPayment] = useState("card");
  const [orderId] = useState(() => `ORD-${Date.now().toString().slice(-6)}`);

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    zip: "",
    notes: "",
  });

  // Stripe State
  const [stripePromise, setStripePromise] = useState(null);
  const [clientSecret, setClientSecret] = useState("");
  const [loadingIntent, setLoadingIntent] = useState(false);
  const [isProcessingCard, setIsProcessingCard] = useState(false);
  const triggerStripeRef = useRef(null);

  // Subscription Discount State
  const [subscriptionDiscount, setSubscriptionDiscount] = useState(null);

  // Promo / Campaign Discount State
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [validatingPromo, setValidatingPromo] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("flamebox_token");
    if (!token) return;
    fetch(`${API_BASE}/api/subscriptions/active-discount`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.success && data.discountPercent > 0) {
          setSubscriptionDiscount({
            discountPercent: data.discountPercent,
            plan: data.plan,
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleApplyPromo = async () => {
    if (!promoCodeInput.trim()) return;
    setValidatingPromo(true);
    try {
      const res = await fetch(`${API_BASE}/api/campaigns/validate-promo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promoCode: promoCodeInput.trim().toUpperCase(),
          subtotal,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Invalid promo code");
      }
      setAppliedPromo(data);
      toast.success(`Coupon applied! ${data.promoCode} (${data.discountValue}% OFF)`);
      setClientSecret(""); // Invalidate Stripe PaymentIntent to regenerate with discount
    } catch (err) {
      toast.error(err.message || "Failed to validate promo code");
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoCodeInput("");
    setClientSecret("");
    toast.info("Coupon removed.");
  };

  // Server-verified totals (or fallback to client calculation)
  const delivery = subtotal > 0 ? 2.99 : 0;
  const tax = subtotal * 0.08;
  const baseTotal = subtotal + delivery + tax;

  const subscriptionDiscountAmount = subscriptionDiscount
    ? Number(((subtotal * subscriptionDiscount.discountPercent) / 100).toFixed(2))
    : 0;

  const promoDiscountAmount = appliedPromo?.discountAmount || 0;
  const totalCombinedDiscount = subscriptionDiscountAmount + promoDiscountAmount;
  const total = Number(Math.max(0, baseTotal - totalCombinedDiscount).toFixed(2));

  const discountAmount = subscriptionDiscountAmount; // for backward compatibility in existing sections

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // 1. Fetch Stripe publishable key once on mount
  useEffect(() => {
    let isMounted = true;
    const initStripe = async () => {
      const pubKey =
        import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY ||
        window.__STRIPE_PUBLISHABLE_KEY;

      if (pubKey && !pubKey.includes("your_publishable_key")) {
        if (isMounted) setStripePromise(loadStripe(pubKey));
        return;
      }

      // Fallback: fetch from backend config route
      try {
        const res = await fetch(`${API_BASE}/api/payments/config`);
        if (res.ok) {
          const data = await res.json();
          if (data.publishableKey && isMounted) {
            setStripePromise(loadStripe(data.publishableKey));
          }
        }
      } catch (err) {
        console.warn("[Stripe] Failed to fetch publishable key config:", err);
      }
    };
    initStripe();
    return () => {
      isMounted = false;
    };
  }, []);

  const isDeliveryComplete = Boolean(
    form.name.trim() &&
      form.email.trim() &&
      form.phone.trim() &&
      form.address.trim() &&
      form.city.trim() &&
      form.zip.trim()
  );

  // 2. Request PaymentIntent when switching to Card or when delivery details are completed
  const initPaymentIntent = useCallback(async () => {
    if (!isDeliveryComplete || lines.length === 0) return;
    if (clientSecret) return; // Already initialized

    setLoadingIntent(true);
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/payments/create-payment-intent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId,
          customer: {
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim(),
            address: `${form.address.trim()}, ${form.city.trim()} ${form.zip.trim()}`,
            notes: form.notes?.trim() || "",
          },
          items: lines.map((l) => ({
            id: String(l.item.id),
            qty: Number(l.qty),
            name: l.item.name,
          })),
          promoCode: appliedPromo?.promoCode || null,
          orderType: "delivery",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to initialize payment gateway.");
      }

      setClientSecret(data.clientSecret);
    } catch (err) {
      console.error("[initPaymentIntent] Error:", err);
      toast.error(err.message || "Could not set up card payment. Please try again.");
    } finally {
      setLoadingIntent(false);
    }
  }, [clientSecret, form, isDeliveryComplete, lines, orderId, appliedPromo]);

  // Auto-initialize PaymentIntent when card is selected and delivery is complete
  useEffect(() => {
    if (payment === "card" && isDeliveryComplete && !clientSecret && !loadingIntent) {
      const timer = setTimeout(() => {
        initPaymentIntent();
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [payment, isDeliveryComplete, clientSecret, loadingIntent, initPaymentIntent]);

  // 3. Handle Form Submit (Both COD and Card Payment)
  const onSubmit = async (e) => {
    e.preventDefault();

    if (lines.length === 0) {
      toast.error("Your cart is empty");
      return;
    }

    if (!isDeliveryComplete) {
      toast.error("Please fill in all delivery details");
      return;
    }

    // ── Cash on Delivery Flow ────────────────────────────────────────────────
    if (payment === "cod") {
      const codOrder = {
        id: orderId,
        customer: {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          address: `${form.address.trim()}, ${form.city.trim()} ${form.zip.trim()}`,
          notes: form.notes?.trim() || "",
        },
        items: lines.map((l) => ({
          id: String(l.item.id),
          name: l.item.name,
          price: Number(l.item.price),
          qty: Number(l.qty),
          image: l.item.image || "",
        })),
        payment_method: "cod",
        paymentMethod: "cod",
        paymentStatus: "pending",
        subtotal: Number(subtotal.toFixed(2)),
        delivery: Number(delivery.toFixed(2)),
        tax: Number(tax.toFixed(2)),
        total: Number(total.toFixed(2)),
        subscriptionDiscount: discountAmount,
        subscriptionDiscountPercent: subscriptionDiscount?.discountPercent || 0,
        subscriptionPlan: subscriptionDiscount?.plan || null,
        totalBeforeDiscount: totalCombinedDiscount > 0 ? Number(baseTotal.toFixed(2)) : null,
        couponDiscount: promoDiscountAmount,
        couponCode: appliedPromo?.promoCode || null,
        campaignId: appliedPromo?.campaignId || null,
        orderType: "delivery",
        status: "Pending",
        created_at: new Date().toISOString(),
      };

      try {
        const token = localStorage.getItem("flamebox_token");
        const response = await fetch(`${API_BASE}/api/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(codOrder),
        });

        if (!response.ok) {
          throw new Error("Failed to place Cash on Delivery order.");
        }

        // Cache order in local storage
        try {
          const existing = JSON.parse(
            localStorage.getItem("flamebox_orders") || "[]"
          );
          localStorage.setItem(
            "flamebox_orders",
            JSON.stringify([codOrder, ...existing])
          );
        } catch (_) {}

        setPlaced(true);
        clear();
        toast.success("Order placed! Pay cash upon arrival 💵");
      } catch (err) {
        console.error("Failed to place COD order:", err);
        toast.error(err.message || "Failed to place order. Please try again.");
      }
      return;
    }

    // ── Stripe Card Payment Flow ─────────────────────────────────────────────
    if (payment === "card") {
      if (!clientSecret) {
        toast.info("Initializing secure payment session...");
        await initPaymentIntent();
        return;
      }

      if (triggerStripeRef.current) {
        const res = await triggerStripeRef.current();
        if (res?.error) {
          toast.error(res.error);
        }
      }
    }
  };

  const handleStripeSuccess = async (paymentIntent) => {
    // Notify backend immediately to confirm with Stripe API
    try {
      const token = localStorage.getItem("flamebox_token");
      await fetch(`${API_BASE}/api/payments/confirm-client-payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          orderId,
          paymentIntentId: paymentIntent.id,
        }),
      });
    } catch (notifyErr) {
      console.warn("Could not immediately notify backend:", notifyErr);
    }

    // Cache order in local storage for order history
    const paidOrder = {
      id: orderId,
      customer: {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        address: `${form.address.trim()}, ${form.city.trim()} ${form.zip.trim()}`,
        notes: form.notes?.trim() || "",
      },
      items: lines.map((l) => ({
        id: String(l.item.id),
        name: l.item.name,
        price: Number(l.item.price),
        qty: Number(l.qty),
        image: l.item.image || "",
      })),
      payment_method: "stripe",
      paymentMethod: "stripe",
      paymentStatus: "paid",
      subtotal: Number(subtotal.toFixed(2)),
      delivery: Number(delivery.toFixed(2)),
      tax: Number(tax.toFixed(2)),
      total: Number(total.toFixed(2)),
      subscriptionDiscount: discountAmount,
      subscriptionDiscountPercent: subscriptionDiscount?.discountPercent || 0,
      subscriptionPlan: subscriptionDiscount?.plan || null,
      totalBeforeDiscount: totalCombinedDiscount > 0 ? Number(baseTotal.toFixed(2)) : null,
      couponDiscount: promoDiscountAmount,
      couponCode: appliedPromo?.promoCode || null,
      campaignId: appliedPromo?.campaignId || null,
      orderType: "delivery",
      status: "Preparing",
      stripePaymentIntentId: paymentIntent.id,
      created_at: new Date().toISOString(),
    };

    try {
      const existing = JSON.parse(
        localStorage.getItem("flamebox_orders") || "[]"
      );
      localStorage.setItem(
        "flamebox_orders",
        JSON.stringify([paidOrder, ...existing.filter((o) => o.id !== orderId)])
      );
    } catch (_) {}

    clear();
    toast.success("Payment verified! Your order is being prepared 🔥");
    navigate({
      to: "/payment-success",
      search: { orderId },
    });
  };

  // Appearance configuration for Stripe Elements matching Flamebox theme
  const stripeAppearance = useMemo(() => {
    const isLight = theme === "light";
    return {
      theme: isLight ? "stripe" : "night",
      variables: {
        colorPrimary: "#ea580c",
        colorBackground: isLight ? "#ffffff" : "#18181b",
        colorText: isLight ? "#09090b" : "#f4f4f5",
        colorDanger: "#ef4444",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
        borderRadius: "14px",
        spacingUnit: "4.5px",
      },
      rules: {
        ".Input": {
          border: isLight ? "1px solid #e4e4e7" : "1px solid #27272a",
          boxShadow: "none",
        },
        ".Input:focus": {
          border: "1px solid #ea580c",
          boxShadow: "0 0 0 1px #ea580c",
        },
        ".Tab": {
          border: isLight ? "1px solid #e4e4e7" : "1px solid #27272a",
        },
        ".Tab--selected": {
          borderColor: "#ea580c",
          backgroundColor: isLight ? "#fff7ed" : "#2a1b12",
        },
      },
    };
  }, [theme]);

  // Order Confirmed Screen for COD
  if (placed) {
    return (
      <div className="flex min-h-screen flex-col">
        <main className="flex flex-1 items-center justify-center px-4 py-16">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-lg animate-in fade-in-50 duration-300">
            <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-full bg-brand/10">
              <CheckCircle2 className="h-9 w-9 text-brand" />
            </div>
            <h1 className="font-display text-3xl font-bold">Order Confirmed!</h1>
            <p className="mt-2 text-muted-foreground text-sm">
              Thank you {form.name || "friend"} — your delicious meal is being prepared and will
              arrive in 25–35 minutes.
            </p>
            <div className="my-4 rounded-2xl bg-secondary/40 p-3 text-xs text-muted-foreground">
              Order ID: <strong className="text-foreground">{orderId}</strong> · Payment: <strong>Cash on Delivery (${total.toFixed(2)})</strong>
            </div>
            <div className="mt-6 flex flex-col gap-3">
              <Button
                asChild
                className="h-11 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
              >
                <Link to="/menu">Order More</Link>
              </Button>
              <Button asChild variant="outline" className="h-11 rounded-full font-semibold">
                <Link to="/">Back to Home</Link>
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Cart Empty Screen
  if (lines.length === 0) {
    return (
      <div className="flex min-h-screen flex-col">
        <main className="flex flex-1 items-center justify-center px-4 py-16">
          <div className="text-center">
            <h1 className="font-display text-3xl font-bold">Your cart is empty</h1>
            <p className="mt-2 text-muted-foreground">Add something delicious first.</p>
            <Button
              asChild
              className="mt-6 h-11 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
            >
              <Link to="/menu">Browse Menu</Link>
            </Button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex-1 bg-secondary/30 py-8">
        <div className="mx-auto max-w-6xl px-4">
          <button
            onClick={() => navigate({ to: "/menu" })}
            className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition"
          >
            <ArrowLeft className="h-4 w-4" /> Back to menu
          </button>
          <h1 className="font-display text-4xl md:text-5xl font-bold">Checkout</h1>
          <p className="mt-1 text-muted-foreground">Complete your order in a few quick steps.</p>

          <form onSubmit={onSubmit} className="mt-8 grid gap-6 lg:grid-cols-[1fr_400px]">
            <div className="space-y-6">
              {/* Delivery Details Section */}
              <section className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                <div className="mb-4 flex items-center gap-2">
                  <Truck className="h-5 w-5 text-brand" />
                  <h2 className="font-display text-2xl font-bold">Delivery Details</h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label htmlFor="name">Full Name</Label>
                    <Input
                      id="name"
                      value={form.name}
                      onChange={set("name")}
                      placeholder="Eman Khan"
                      className="mt-1.5"
                      required
                      disabled={isProcessingCard}
                    />
                  </div>
                  <div>
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      value={form.email}
                      onChange={set("email")}
                      placeholder="you@example.com"
                      className="mt-1.5"
                      required
                      disabled={isProcessingCard}
                    />
                  </div>
                  <div>
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      value={form.phone}
                      onChange={set("phone")}
                      placeholder="+1 555 123 4567"
                      className="mt-1.5"
                      required
                      disabled={isProcessingCard}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="address">Street Address</Label>
                    <Input
                      id="address"
                      value={form.address}
                      onChange={set("address")}
                      placeholder="123 Flavor Street"
                      className="mt-1.5"
                      required
                      disabled={isProcessingCard}
                    />
                  </div>
                  <div>
                    <Label htmlFor="city">City</Label>
                    <Input
                      id="city"
                      value={form.city}
                      onChange={set("city")}
                      placeholder="Foodville"
                      className="mt-1.5"
                      required
                      disabled={isProcessingCard}
                    />
                  </div>
                  <div>
                    <Label htmlFor="zip">ZIP Code</Label>
                    <Input
                      id="zip"
                      value={form.zip}
                      onChange={set("zip")}
                      placeholder="12345"
                      className="mt-1.5"
                      required
                      disabled={isProcessingCard}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label htmlFor="notes">Delivery Notes (optional)</Label>
                    <Textarea
                      id="notes"
                      value={form.notes}
                      onChange={set("notes")}
                      placeholder="Ring the bell twice, leave by the door…"
                      className="mt-1.5"
                      disabled={isProcessingCard}
                    />
                  </div>
                </div>
              </section>

              {/* Payment Method Section */}
              <section className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-brand" />
                    <h2 className="font-display text-2xl font-bold">Payment Method</h2>
                  </div>
                  <span className="text-xs text-muted-foreground flex items-center gap-1">
                    <Lock className="h-3 w-3 text-brand" /> SSL Encrypted
                  </span>
                </div>

                <RadioGroup
                  value={payment}
                  onValueChange={(val) => {
                    setPayment(val);
                  }}
                  className="grid gap-3 sm:grid-cols-2"
                >
                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition ${
                      payment === "card"
                        ? "border-brand bg-brand/5 shadow-sm"
                        : "border-border hover:bg-secondary/40"
                    }`}
                  >
                    <RadioGroupItem value="card" id="pm-card" />
                    <CreditCard className="h-5 w-5 text-brand" />
                    <div>
                      <span className="font-semibold block">Credit / Debit Card</span>
                      <span className="text-xs text-muted-foreground">Stripe Hosted Elements</span>
                    </div>
                  </label>

                  <label
                    className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition ${
                      payment === "cod"
                        ? "border-brand bg-brand/5 shadow-sm"
                        : "border-border hover:bg-secondary/40"
                    }`}
                  >
                    <RadioGroupItem value="cod" id="pm-cod" />
                    <Wallet className="h-5 w-5 text-emerald-500" />
                    <div>
                      <span className="font-semibold block">Cash on Delivery</span>
                      <span className="text-xs text-muted-foreground">Pay cash when food arrives</span>
                    </div>
                  </label>
                </RadioGroup>

                {/* Stripe Elements Form for Card Payment */}
                {payment === "card" && (
                  <div className="mt-5 pt-4 border-t border-border/80">
                    {!isDeliveryComplete ? (
                      <div className="rounded-2xl border border-dashed border-border/80 bg-secondary/20 p-5 text-center text-sm text-muted-foreground">
                        <CreditCard className="mx-auto mb-2 h-7 w-7 text-brand/70" />
                        <p className="font-medium text-foreground">
                          Please enter your delivery details above
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
                          Fill in your name, email, phone, and address above to load the secure card form.
                        </p>
                      </div>
                    ) : loadingIntent ? (
                      <div className="flex flex-col items-center justify-center py-8 text-center text-sm text-muted-foreground gap-2">
                        <RefreshCw className="h-6 w-6 animate-spin text-brand" />
                        <span className="font-medium">Connecting to Stripe secure gateway...</span>
                      </div>
                    ) : clientSecret && stripePromise ? (
                      <Elements
                        stripe={stripePromise}
                        options={{
                          clientSecret,
                          appearance: stripeAppearance,
                        }}
                      >
                        <StripePaymentSection
                          orderId={orderId}
                          total={total}
                          onSuccess={handleStripeSuccess}
                          onError={(msg) => toast.error(msg)}
                          isProcessing={isProcessingCard}
                          setIsProcessing={setIsProcessingCard}
                          triggerRef={triggerStripeRef}
                        />
                      </Elements>
                    ) : (
                      <div className="text-center py-4">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={initPaymentIntent}
                          className="rounded-full gap-2 text-xs"
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Initialize Secure Card Gateway
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Order Summary Aside */}
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <div className="rounded-3xl border border-border bg-card p-6 shadow-sm">
                <h2 className="font-display text-2xl font-bold">Order Summary</h2>
                <ul className="mt-4 space-y-3 max-h-72 overflow-y-auto pr-1">
                  {lines.map((l) => (
                    <li key={l.item.id} className="flex gap-3">
                      <img
                        src={l.item.image}
                        alt={l.item.name}
                        className="h-14 w-14 rounded-xl object-cover border border-border/50"
                        loading="lazy"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{l.item.name}</p>
                        <p className="text-xs text-muted-foreground">Qty {l.qty}</p>
                      </div>
                      <p className="text-sm font-bold">
                        ${(l.qty * Number(l.item.price)).toFixed(2)}
                      </p>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 space-y-1.5 border-t border-border pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-medium">${subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Delivery</span>
                    <span className="font-medium">${delivery.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tax (8%)</span>
                    <span className="font-medium">${tax.toFixed(2)}</span>
                  </div>

                  {/* Subscription Automatic Discount */}
                  {subscriptionDiscount && subscriptionDiscountAmount > 0 && (
                    <div className="flex justify-between items-center text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1.5 rounded-xl border border-emerald-500/20 text-xs font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Crown className="h-3.5 w-3.5 text-brand" />
                        {subscriptionDiscount.plan === "monthly" ? "Monthly" : "Yearly"} Subscriber Discount ({subscriptionDiscount.discountPercent}% OFF)
                      </span>
                      <span>-${subscriptionDiscountAmount.toFixed(2)}</span>
                    </div>
                  )}

                  {/* Promo / Coupon Discount */}
                  {appliedPromo && promoDiscountAmount > 0 && (
                    <div className="flex justify-between items-center text-brand bg-brand/10 px-2.5 py-1.5 rounded-xl border border-brand/20 text-xs font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Tag className="h-3.5 w-3.5" />
                        Promo ({appliedPromo.promoCode}): {appliedPromo.discountValue}% OFF
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span>-${promoDiscountAmount.toFixed(2)}</span>
                        <button
                          type="button"
                          onClick={handleRemovePromo}
                          className="hover:text-destructive text-muted-foreground ml-1"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Promo Code Input Field */}
                  {!appliedPromo ? (
                    <div className="pt-2 border-t border-dashed border-border/80">
                      <div className="flex gap-1.5">
                        <Input
                          placeholder="Promo / Coupon code"
                          value={promoCodeInput}
                          onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                          className="h-8 text-xs uppercase"
                        />
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={validatingPromo || !promoCodeInput.trim()}
                          onClick={handleApplyPromo}
                          className="h-8 text-xs rounded-lg px-3 font-semibold"
                        >
                          {validatingPromo ? (
                            <RefreshCw className="h-3 w-3 animate-spin" />
                          ) : (
                            "Apply"
                          )}
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {!subscriptionDiscount && (
                    <div className="pt-1">
                      <Link
                        to="/subscriptions"
                        className="inline-flex items-center gap-1.5 text-[11px] text-brand hover:underline font-medium"
                      >
                        <Sparkles className="h-3 w-3" />
                        Get up to 5% automatic discount with Premium Plans →
                      </Link>
                    </div>
                  )}

                  <div className="mt-2 flex justify-between items-baseline border-t border-border pt-2 text-base font-bold">
                    <span>Total</span>
                    <div className="flex items-baseline gap-2">
                      {totalCombinedDiscount > 0 && (
                        <span className="text-xs text-muted-foreground line-through font-normal">
                          ${baseTotal.toFixed(2)}
                        </span>
                      )}
                      <span className="text-brand font-display text-lg">
                        ${total.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isProcessingCard || loadingIntent}
                  className="mt-5 h-12 w-full rounded-full bg-brand text-brand-foreground text-base font-semibold hover:bg-brand/90 transition shadow-sm"
                >
                  {isProcessingCard ? (
                    <span className="flex items-center gap-2">
                      <RefreshCw className="h-4 w-4 animate-spin" /> Authorizing Payment...
                    </span>
                  ) : payment === "card" ? (
                    `Pay $${total.toFixed(2)} with Card`
                  ) : (
                    `Place Order · $${total.toFixed(2)}`
                  )}
                </Button>

                <p className="mt-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-1">
                  <Lock className="h-3 w-3 text-brand" />
                  <span>Secure 256-bit checkout · Estimated delivery 25–35 min</span>
                </p>
              </div>
            </aside>
          </form>
        </div>
      </main>
    </div>
  );
}
