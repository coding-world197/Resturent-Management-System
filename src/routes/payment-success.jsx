import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { CheckCircle2, Clock, UtensilsCrossed, RefreshCw, AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCart } from "@/lib/cart-context";

export const Route = createFileRoute("/payment-success")({
  validateSearch: (search) => ({
    orderId: typeof search.orderId === "string" ? search.orderId : "",
    payment_intent: typeof search.payment_intent === "string" ? search.payment_intent : "",
    payment_intent_client_secret:
      typeof search.payment_intent_client_secret === "string"
        ? search.payment_intent_client_secret
        : "",
  }),
  component: PaymentSuccessPage,
});

function PaymentSuccessPage() {
  const { orderId } = Route.useSearch();
  const { clear } = useCart();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pollingCount, setPollingCount] = useState(0);
  const pollTimerRef = useRef(null);

  // Clear cart upon arriving at success page
  useEffect(() => {
    clear();
  }, [clear]);

  useEffect(() => {
    if (!orderId) {
      setLoading(false);
      return;
    }

    const API_BASE =
      import.meta.env.VITE_API_BASE_URL ||
      import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
      "http://localhost:5000";

    const fetchStatus = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/payments/order-status/${orderId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.order) {
            setOrder(data.order);
            // If already marked as paid, we can stop polling
            if (data.order.paymentStatus === "paid") {
              setLoading(false);
              if (pollTimerRef.current) clearInterval(pollTimerRef.current);
              return;
            }
          }
        }
      } catch (err) {
        console.warn("[PaymentSuccess] Error fetching order status:", err);
      }
      setLoading(false);
    };

    // Initial fetch
    fetchStatus();

    // Poll every 2 seconds for up to 10 attempts (20s) to give webhook time to process
    let attempts = 0;
    pollTimerRef.current = setInterval(() => {
      attempts += 1;
      setPollingCount(attempts);
      fetchStatus();
      if (attempts >= 10) {
        clearInterval(pollTimerRef.current);
      }
    }, 2000);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [orderId]);

  const isPaid = order?.paymentStatus === "paid";

  return (
    <div className="flex min-h-[85vh] items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-xl text-center animate-in fade-in-50 duration-300">
        {/* Animated Icon */}
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-full bg-brand/10 border-2 border-brand/30">
          <CheckCircle2 className="h-10 w-10 text-brand animate-in zoom-in-75 duration-300" />
        </div>

        <h1 className="font-display text-3xl md:text-4xl font-bold">
          Payment Received!
        </h1>
        <p className="mt-2 text-muted-foreground text-sm md:text-base">
          Thank you{order?.customerName ? `, ${order.customerName}` : ""}! Your order has been placed and confirmed.
        </p>

        {/* Order Details Card */}
        <div className="mt-6 rounded-2xl bg-secondary/40 border border-border/80 p-5 text-left text-sm space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-border/60">
            <span className="text-muted-foreground font-medium">Order ID</span>
            <span className="font-display font-bold text-foreground">
              {orderId || "N/A"}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Payment Status</span>
            <div>
              {isPaid ? (
                <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
                  💳 Paid Successfully
                </Badge>
              ) : (
                <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30 inline-flex items-center gap-1">
                  <RefreshCw className="h-3 w-3 animate-spin" /> Confirming with bank...
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Kitchen Status</span>
            <Badge className="bg-blue-500/15 text-blue-600 border-blue-500/30">
              {order?.status || "Preparing 🔥"}
            </Badge>
          </div>

          {order?.total !== undefined && (
            <div className="flex items-center justify-between pt-2 border-t border-border/60 font-semibold">
              <span>Total Paid</span>
              <span className="text-brand font-display text-base">
                ${Number(order.total).toFixed(2)}
              </span>
            </div>
          )}
        </div>

        {/* Delivery / Prep Notice */}
        <div className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Clock className="h-4 w-4 text-brand" />
          <span>Estimated prep & delivery time: <strong>25–35 minutes</strong></span>
        </div>

        {/* Action Buttons */}
        <div className="mt-8 flex flex-col sm:flex-row gap-3">
          <Button
            asChild
            className="flex-1 h-12 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
          >
            <Link to="/menu">
              <UtensilsCrossed className="mr-2 h-4 w-4" /> Order More
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="flex-1 h-12 rounded-full font-semibold border-border"
          >
            <Link to="/">Back to Home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

