import { createFileRoute, Link } from "@tanstack/react-router";
import { XCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/subscription-cancel")({
  head: () => ({
    meta: [{ title: "Subscription Cancelled — Flamebox" }],
  }),
  component: SubscriptionCancelPage,
});

function SubscriptionCancelPage() {
  return (
    <div className="flex min-h-[85vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-xl text-center animate-in fade-in-50 duration-300">
        <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-full bg-rose-500/10 border-2 border-rose-500/30">
          <XCircle className="h-10 w-10 text-rose-500 animate-in zoom-in-75 duration-300" />
        </div>

        <h1 className="font-display text-3xl font-bold">Checkout Cancelled</h1>
        <p className="mt-2 text-muted-foreground text-sm">
          No charge was made to your account. You can review our plans and subscribe anytime.
        </p>

        <div className="mt-8 flex flex-col gap-3">
          <Button
            asChild
            className="h-12 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
          >
            <Link to="/subscriptions">
              <RefreshCw className="mr-2 h-4 w-4" /> Try Subscribing Again
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-12 rounded-full font-semibold border-border"
          >
            <Link to="/menu">
              <ArrowLeft className="mr-2 h-4 w-4" /> Back to Menu
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

