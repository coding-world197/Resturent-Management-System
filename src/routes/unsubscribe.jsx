import { createFileRoute, useSearch, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle2, AlertCircle, RefreshCw, Flame, MailX } from "lucide-react";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
  "http://localhost:5000";

export const Route = createFileRoute("/unsubscribe")({
  component: UnsubscribePage,
});

function UnsubscribePage() {
  const search = useSearch({ strict: false });
  const email = search.email || "";
  const token = search.token || "";

  const [status, setStatus] = useState("loading"); // "loading" | "success" | "error"
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!email || !token) {
      setStatus("error");
      setErrorMessage("Invalid or expired unsubscribe link.");
      return;
    }

    const performUnsubscribe = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/campaigns/unsubscribe`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, token, reason: "Direct link opt-out" }),
        });

        const data = await res.json();
        if (res.ok && data.success) {
          setStatus("success");
        } else {
          setStatus("error");
          setErrorMessage(data.error || "Failed to process unsubscribe request.");
        }
      } catch (err) {
        setStatus("error");
        setErrorMessage("Network error. Please try again.");
      }
    };

    performUnsubscribe();
  }, [email, token]);

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-xl text-center space-y-5">
        {/* Flamebox Brand */}
        <div className="flex justify-center">
          <Link to="/" className="inline-flex items-center gap-2">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand text-brand-foreground shadow-md">
              <Flame className="h-6 w-6" />
            </span>
            <span className="font-display text-2xl font-bold tracking-wide text-foreground">
              FLAME<span className="text-brand">BOX</span>
            </span>
          </Link>
        </div>

        {status === "loading" && (
          <div className="py-8 space-y-3">
            <RefreshCw className="h-10 w-10 animate-spin text-brand mx-auto" />
            <h2 className="font-display text-xl font-bold">Updating preferences...</h2>
            <p className="text-xs text-muted-foreground">
              Please wait while we update your email subscription settings.
            </p>
          </div>
        )}

        {status === "success" && (
          <div className="py-4 space-y-3">
            <div className="grid h-14 w-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 mx-auto">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="font-display text-2xl font-bold text-foreground">
              Unsubscribed Successfully
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              <strong>{email}</strong> has been removed from all Flamebox promotional and marketing campaigns.
            </p>
            <div className="rounded-2xl bg-secondary/40 p-3.5 border border-border/80 text-xs text-muted-foreground text-left">
              ℹ️ <strong>Note:</strong> You will still receive essential transactional emails, such as order receipts and invoices, whenever you place an order.
            </div>
            <div className="pt-2">
              <Button asChild className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90">
                <Link to="/">Return to Flamebox Home</Link>
              </Button>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="py-4 space-y-3">
            <div className="grid h-14 w-14 place-items-center rounded-full bg-destructive/15 text-destructive mx-auto">
              <AlertCircle className="h-8 w-8" />
            </div>
            <h2 className="font-display text-2xl font-bold text-foreground">
              Unable to Unsubscribe
            </h2>
            <p className="text-sm text-muted-foreground">
              {errorMessage || "Invalid or tampered unsubscribe link."}
            </p>
            <div className="pt-2">
              <Button asChild variant="outline" className="rounded-full">
                <Link to="/">Go to Home</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
