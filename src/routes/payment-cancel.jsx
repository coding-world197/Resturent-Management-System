import { createFileRoute, Link } from "@tanstack/react-router";
import { XCircle, ArrowLeft, RefreshCw, ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/payment-cancel")({
  validateSearch: (search) => ({
    orderId: typeof search.orderId === "string" ? search.orderId : "",
  }),
  component: PaymentCancelPage,
});

function PaymentCancelPage() {
  const { orderId } = Route.useSearch();

  return (
    <div className="flex min-h-[85vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-xl text-center animate-in fade-in-50 duration-300">
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-full bg-destructive/10 border-2 border-destructive/20">
          <XCircle className="h-10 w-10 text-destructive" />
        </div>

        <h1 className="font-display text-3xl font-bold">
          Payment Cancelled
        </h1>
        <p className="mt-2 text-muted-foreground text-sm">
          Your card payment was not completed and no funds were charged.
          {orderId ? ` (Order ${orderId})` : ""}
        </p>

        <p className="mt-4 text-xs text-muted-foreground bg-secondary/50 p-3 rounded-xl border border-border/60">
          Your items are still waiting in your cart. You can try card checkout again or switch to Cash on Delivery.
        </p>

        <div className="mt-8 flex flex-col gap-3">
          <Button
            asChild
            className="h-12 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
          >
            <Link to="/checkout">
              <RefreshCw className="mr-2 h-4 w-4" /> Try Checkout Again
            </Link>
          </Button>

          <Button
            asChild
            variant="outline"
            className="h-12 rounded-full font-semibold border-border"
          >
            <Link to="/menu">
              <ShoppingBag className="mr-2 h-4 w-4" /> Back to Menu
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

