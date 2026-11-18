import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import {
  Crown,
  Zap,
  Clock,
  CheckCircle2,
  Sparkles,
  Star,
  Loader2,
  CreditCard,
  AlertCircle,
  XCircle,
} from "lucide-react";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
  "http://localhost:5000";

export const Route = createFileRoute("/subscriptions")({
  head: () => ({
    meta: [
      { title: "Subscription Plans — Flamebox" },
      {
        name: "description",
        content: "Save on every order with Flamebox subscription plans.",
      },
    ],
  }),
  component: SubscriptionsPage,
});

const plans = [
  {
    key: "monthly",
    name: "Monthly Plan",
    price: 50,
    period: "month",
    discount: 5,
    icon: Zap,
    features: [
      "5% OFF on Every Order",
      "Valid for 30 Days",
      "Automatic Order Discount",
      "Priority Customer Support",
      "Cancel Anytime",
    ],
    badge: null,
    highlight: true,
  },
  {
    key: "yearly",
    name: "Yearly Plan",
    price: 189,
    period: "year",
    discount: 2,
    icon: Crown,
    features: [
      "2% OFF on Every Order",
      "Valid for 365 Days",
      "Automatic Order Discount",
      "Best Value — Long-Term Savings",
      "Priority Customer Support",
    ],
    badge: "Best Value",
    highlight: false,
  },
];

function SubscriptionsPage() {
  const { user } = useAuth();
  const [subscription, setSubscription] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(null); // "monthly" | "yearly" | "cancel" | null
  const [cancelConfirm, setCancelConfirm] = useState(false);

  const fetchSub = async () => {
    const token = localStorage.getItem("flamebox_token");
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/subscriptions/my`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.subscription) {
          setSubscription(data.subscription);
        } else {
          setSubscription(null);
        }
      }
    } catch (err) {
      console.error("Failed to fetch subscription:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSub();
  }, [user]);

  // Subscribe via Stripe Checkout Session
  const handleSubscribe = async (planKey) => {
    const token = localStorage.getItem("flamebox_token");
    if (!token) {
      toast.info("Please log in to choose a subscription plan.");
      return;
    }

    setActionLoading(planKey);
    try {
      const res = await fetch(
        `${API_BASE}/api/subscriptions/create-checkout-session`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ plan: planKey }),
        }
      );
      const data = await res.json();

      if (data.success && data.url) {
        // Redirect customer to Stripe Checkout
        window.location.href = data.url;
      } else {
        toast.error(data.error || "Failed to start checkout session.");
        setActionLoading(null);
      }
    } catch (err) {
      console.error(err);
      toast.error("Network error. Please try again.");
      setActionLoading(null);
    }
  };

  // Manage / Cancel subscription at period end
  const handleCancelSubscription = async () => {
    const token = localStorage.getItem("flamebox_token");
    if (!token) return;

    setActionLoading("cancel");
    try {
      const res = await fetch(`${API_BASE}/api/subscriptions/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();

      if (data.success) {
        toast.success(data.message || "Subscription cancellation scheduled.");
        setSubscription(data.subscription);
        setCancelConfirm(false);
      } else {
        toast.error(data.error || "Failed to cancel subscription.");
      }
    } catch (err) {
      toast.error("Failed to cancel subscription.");
    } finally {
      setActionLoading(null);
    }
  };

  const currentPlanKey = subscription?.planType || subscription?.plan;
  const isSubscriptionActive =
    subscription &&
    (subscription.status === "active" || subscription.status === "past_due");

  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex-1 bg-secondary/30 py-12">
        <div className="mx-auto max-w-5xl px-4">
          {/* Hero Section */}
          <div className="text-center mb-12 animate-in fade-in-50 duration-300">
            <div className="inline-flex items-center gap-2 rounded-full bg-brand/10 border border-brand/20 px-4 py-1.5 text-sm font-medium text-brand mb-6">
              <Sparkles className="h-4 w-4" />
              Stripe Recurring Billing · Automated Savings
            </div>
            <h1 className="font-display text-4xl md:text-5xl lg:text-6xl font-bold tracking-tight">
              🔥 Flamebox <span className="text-brand">Premium Plans</span>
            </h1>
            <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
              Save on every order with automated subscription discounts. Powered by secure Stripe Checkout.
            </p>
          </div>

          {/* Active Subscription Management Banner */}
          {isSubscriptionActive && (
            <div className="mb-10 rounded-3xl border border-brand/40 bg-card p-6 shadow-md animate-in fade-in-50 duration-300">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="grid h-14 w-14 place-items-center rounded-2xl bg-brand/10 border border-brand/20">
                    <Crown className="h-8 w-8 text-brand" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-xl font-bold capitalize">
                        {currentPlanKey} Subscription Active
                      </h3>
                      <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30 text-xs font-semibold">
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        {subscription.discountPercentage || subscription.discountPercent}% OFF Every Order
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground mt-1.5">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        Started: {new Date(subscription.startDate || subscription.createdAt).toLocaleDateString()}
                      </span>
                      {subscription.currentPeriodEnd && (
                        <span className="flex items-center gap-1">
                          <CreditCard className="h-3.5 w-3.5" />
                          {subscription.cancelAtPeriodEnd ? "Expires On: " : "Next Billing: "}
                          <strong className="text-foreground">
                            {new Date(subscription.currentPeriodEnd).toLocaleDateString("en-US", {
                              year: "numeric",
                              month: "long",
                              day: "numeric",
                            })}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-2 self-stretch md:self-auto">
                  {subscription.cancelAtPeriodEnd ? (
                    <Badge variant="outline" className="text-amber-500 border-amber-500/30 px-3 py-1.5 text-xs">
                      Cancels at end of cycle
                    </Badge>
                  ) : cancelConfirm ? (
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="destructive"
                        className="rounded-full text-xs"
                        disabled={actionLoading === "cancel"}
                        onClick={handleCancelSubscription}
                      >
                        {actionLoading === "cancel" ? "Cancelling..." : "Confirm Cancel"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="rounded-full text-xs"
                        onClick={() => setCancelConfirm(false)}
                      >
                        Keep Plan
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => setCancelConfirm(true)}
                    >
                      Cancel at Period End
                    </Button>
                  )}

                  <Button asChild size="sm" className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90 text-xs font-semibold">
                    <Link to="/menu">Order Now With Discount →</Link>
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Loading Indicator */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-brand" />
            </div>
          ) : (
            /* Pricing Cards */
            <div className="grid gap-6 md:grid-cols-2 max-w-4xl mx-auto">
              {plans.map((plan) => {
                const isCurrent =
                  isSubscriptionActive && currentPlanKey === plan.key;
                const Icon = plan.icon;

                return (
                  <div
                    key={plan.key}
                    className={`relative rounded-3xl border bg-card p-6 md:p-8 shadow-sm transition-all duration-300 hover:shadow-lg animate-in fade-in-50 ${
                      plan.highlight ? "border-brand/50" : "border-border"
                    } ${isCurrent ? "ring-2 ring-brand/50" : ""}`}
                  >
                    {/* Badge */}
                    {plan.badge && (
                      <div className="absolute -top-3.5 right-6">
                        <Badge className="bg-brand text-brand-foreground font-bold text-xs px-3 py-1 shadow-sm">
                          <Star className="h-3 w-3 mr-1" />
                          {plan.badge}
                        </Badge>
                      </div>
                    )}

                    {/* Plan Header */}
                    <div className="flex items-center gap-3 mb-4">
                      <div
                        className={`grid h-12 w-12 place-items-center rounded-2xl ${
                          plan.highlight ? "bg-brand/10" : "bg-secondary"
                        }`}
                      >
                        <Icon
                          className={`h-6 w-6 ${
                            plan.highlight ? "text-brand" : "text-foreground"
                          }`}
                        />
                      </div>
                      <div>
                        <h3 className="font-display text-xl font-bold">
                          {plan.name}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {plan.discount}% off every order
                        </p>
                      </div>
                    </div>

                    {/* Price */}
                    <div className="mb-6">
                      <div className="flex items-baseline gap-1">
                        <span className="font-display text-4xl font-bold text-brand">
                          ${plan.price}
                        </span>
                        <span className="text-muted-foreground text-sm font-medium">
                          /{plan.period}
                        </span>
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        Recurring subscription via Stripe
                      </span>
                    </div>

                    {/* Features */}
                    <ul className="space-y-3 mb-8">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-center gap-2.5 text-sm">
                          <CheckCircle2 className="h-4 w-4 text-brand shrink-0" />
                          <span className="text-muted-foreground">{feature}</span>
                        </li>
                      ))}
                    </ul>

                    {/* Action Button */}
                    {isCurrent ? (
                      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-3 text-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        ✓ Your Active Plan
                      </div>
                    ) : user ? (
                      <Button
                        onClick={() => handleSubscribe(plan.key)}
                        disabled={actionLoading === plan.key || isSubscriptionActive}
                        className={`w-full h-12 rounded-full font-semibold text-base transition-all ${
                          plan.highlight
                            ? "bg-brand text-brand-foreground hover:bg-brand/90"
                            : "bg-foreground text-background hover:bg-foreground/90"
                        }`}
                      >
                        {actionLoading === plan.key ? (
                          <span className="flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Connecting to Stripe Checkout...
                          </span>
                        ) : isSubscriptionActive ? (
                          "Already Subscribed"
                        ) : (
                          <>
                            <CreditCard className="h-4 w-4 mr-2" />
                            Subscribe Now
                          </>
                        )}
                      </Button>
                    ) : (
                      <Button
                        asChild
                        className={`w-full h-12 rounded-full font-semibold text-base ${
                          plan.highlight
                            ? "bg-brand text-brand-foreground hover:bg-brand/90"
                            : "bg-foreground text-background hover:bg-foreground/90"
                        }`}
                      >
                        <Link to="/login">Log in to Subscribe</Link>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Security & Disclaimer */}
          <div className="text-center mt-12 text-xs text-muted-foreground space-y-1">
            <p>
              🔒 Payments processed securely via Stripe. Subscriptions renew automatically until cancelled.
            </p>
            <p>
              Discounts apply automatically at checkout for all food & beverage orders.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
