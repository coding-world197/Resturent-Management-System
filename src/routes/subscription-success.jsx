import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CheckCircle2, Crown, Sparkles, Clock, ArrowRight, Loader2 } from "lucide-react";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
  "http://localhost:5000";

export const Route = createFileRoute("/subscription-success")({
  validateSearch: (search) => ({
    session_id: typeof search.session_id === "string" ? search.session_id : "",
  }),
  head: () => ({
    meta: [{ title: "Subscription Confirmed — Flamebox" }],
  }),
  component: SubscriptionSuccessPage,
});

function SubscriptionSuccessPage() {
  const { session_id } = Route.useSearch();
  const [loading, setLoading] = useState(true);
  const [subscription, setSubscription] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    const verify = async () => {
      if (!session_id) {
        setLoading(false);
        return;
      }

      try {
        const token = localStorage.getItem("flamebox_token");
        const res = await fetch(
          `${API_BASE}/api/subscriptions/verify-session/${session_id}`,
          {
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          }
        );
        const data = await res.json();

        if (isMounted) {
          if (data.success && data.subscription) {
            setSubscription(data.subscription);
          } else if (data.status === "active") {
            // Subscription confirmed
            setSubscription(data);
          } else {
            setError(data.error || "Subscription verification in progress...");
          }
        }
      } catch (err) {
        if (isMounted) setError(err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    verify();
    return () => {
      isMounted = false;
    };
  }, [session_id]);

  return (
    <div className="flex min-h-[85vh] items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-xl text-center animate-in fade-in-50 duration-300">
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-full bg-brand/10 border-2 border-brand/30">
          <Crown className="h-10 w-10 text-brand animate-in zoom-in-75 duration-300" />
        </div>

        <h1 className="font-display text-3xl md:text-4xl font-bold">
          Subscription Active!
        </h1>
        <p className="mt-2 text-muted-foreground text-sm md:text-base">
          Welcome to Flamebox Premium! Your exclusive order discounts are now active.
        </p>

        {loading ? (
          <div className="py-8 flex flex-col items-center gap-2">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
            <span className="text-xs text-muted-foreground">
              Verifying payment with Stripe...
            </span>
          </div>
        ) : (
          <div className="mt-6 rounded-2xl bg-secondary/40 border border-border/80 p-5 text-left text-sm space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="text-muted-foreground font-medium">Plan</span>
              <span className="font-display font-bold text-foreground capitalize">
                {subscription?.planType || subscription?.plan || "Premium"} Plan
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Order Discount</span>
              <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30 font-bold">
                <CheckCircle2 className="h-3 w-3 mr-1" />
                {subscription?.discountPercentage || subscription?.discountPercent || 5}% OFF Every Order
              </Badge>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Status</span>
              <Badge className="bg-blue-500/15 text-blue-600 border-blue-500/30">
                Active & Recurring
              </Badge>
            </div>

            {subscription?.currentPeriodEnd && (
              <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Next Billing Date
                </span>
                <span className="font-medium text-foreground">
                  {new Date(subscription.currentPeriodEnd).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          <Button
            asChild
            className="flex-1 h-12 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
          >
            <Link to="/menu">
              <Sparkles className="mr-2 h-4 w-4" /> Order with Discount
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="flex-1 h-12 rounded-full font-semibold border-border"
          >
            <Link to="/subscriptions">Manage Subscription</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

