import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";
import { ShoppingBag, Clock, CreditCard, Wallet, UtensilsCrossed, Crown, Sparkles, CheckCircle2, Download, FileText } from "lucide-react";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
  "http://localhost:5000";

export const Route = createFileRoute("/profile")({
  component: Profile,
});

function Profile() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({ full_name: "", phone: "", avatar_url: "" });
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [orders, setOrders] = useState([]);
  const [subscription, setSubscription] = useState(null);

  // Load profile data and recent orders
  useEffect(() => {
    if (!user) return;
    const fetchProfile = async () => {
      try {
        const token = localStorage.getItem("flamebox_token");
        const [profileRes, subRes] = await Promise.all([
          fetch(`${API_BASE}/api/profile`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch(`${API_BASE}/api/subscriptions/my`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (profileRes.ok) {
          const data = await profileRes.json();
          setProfile({
            full_name: data.full_name ?? "",
            phone: data.phone ?? "",
            avatar_url: data.avatar_url ?? "",
          });
        }

        if (subRes.ok) {
          const subData = await subRes.json();
          if (subData.success && subData.subscription) {
            setSubscription(subData.subscription);
          }
        }
      } catch (error) {
        console.error("Failed to load profile/subscription:", error);
      }
    };
    fetchProfile();

    // Load user orders from local storage cache
    try {
      const savedOrders = JSON.parse(
        localStorage.getItem("flamebox_orders") || "[]"
      );
      if (Array.isArray(savedOrders)) {
        setOrders(savedOrders);
      }
    } catch (_) {}
  }, [user]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setProfile((prev) => ({ ...prev, [name]: value }));
  };

  const handleDownloadInvoice = async (orderId) => {
    try {
      const token = localStorage.getItem("flamebox_token");
      toast.info("Generating invoice PDF...");
      const res = await fetch(`${API_BASE}/api/invoices/${orderId}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        throw new Error("Invoice could not be generated yet.");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Flamebox-Invoice-${orderId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Invoice PDF downloaded successfully!");
    } catch (err) {
      toast.error(err.message || "Failed to download invoice.");
    }
  };

  const handleAvatarUpload = async () => {
    toast.error("Avatar upload is not yet implemented on the new API.");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/profile`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          full_name: profile.full_name,
          phone: profile.phone,
        }),
      });
      if (res.ok) {
        toast.success("Profile updated");
      } else {
        toast.error("Failed to update profile");
      }
    } catch (error) {
      toast.error("Failed to update profile");
    }
    setLoading(false);
  };

  if (!user) {
    return (
      <div className="flex min-h-[85vh] items-center justify-center p-4">
        <div className="text-center space-y-3">
          <p className="text-muted-foreground">Please log in to view your profile.</p>
          <Button onClick={() => navigate({ to: "/login" })} className="rounded-full">
            Log In
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 space-y-8 animate-in fade-in-50 duration-300">
      {/* Profile Details Card */}
      <div className="rounded-3xl border border-border bg-card p-6 md:p-8 shadow-sm">
        <div className="flex flex-col items-center mb-8">
          <Avatar className="h-24 w-24 mb-4 border-2 border-brand/20">
            {profile.avatar_url ? (
              <AvatarImage src={profile.avatar_url} alt="Avatar" />
            ) : (
              <AvatarFallback className="text-xl font-bold bg-brand/10 text-brand">
                {profile.full_name?.[0] ?? "U"}
              </AvatarFallback>
            )}
          </Avatar>
          <label
            htmlFor="avatar-upload"
            className="cursor-pointer text-sm text-brand hover:underline"
          >
            {uploading ? "Uploading..." : "Change Avatar"}
          </label>
          <input
            id="avatar-upload"
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleAvatarUpload}
            disabled={uploading}
          />
        </div>

        <form onSubmit={handleSave} className="space-y-4 max-w-md mx-auto">
          <div className="space-y-2">
            <Label htmlFor="full_name">Full Name</Label>
            <Input
              id="full_name"
              name="full_name"
              placeholder="John Doe"
              value={profile.full_name}
              onChange={handleChange}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number</Label>
            <Input
              id="phone"
              name="phone"
              placeholder="+1 555-123-4567"
              value={profile.phone}
              onChange={handleChange}
            />
          </div>
          <div className="pt-2">
            <Button
              type="submit"
              className="w-full h-11 rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
              disabled={loading}
            >
              {loading ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>

        <div className="mt-6 max-w-md mx-auto text-center">
          <Button
            variant="outline"
            onClick={signOut}
            className="w-full h-11 rounded-full"
          >
            Log Out
          </Button>
        </div>
      </div>

      {/* Subscription Status Section */}
      <div className="rounded-3xl border border-border bg-card p-6 md:p-8 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Crown className="h-5 w-5 text-brand" />
            <h2 className="font-display text-2xl font-bold">Subscription & Discounts</h2>
          </div>
          {subscription ? (
            <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30 text-xs font-semibold">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              Active Member
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs">
              No Active Plan
            </Badge>
          )}
        </div>

        {subscription ? (
          <div className="rounded-2xl bg-secondary/30 border border-border p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display text-lg font-bold text-foreground capitalize">
                  {subscription.plan} Plan
                </p>
                <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                  <Clock className="h-3 w-3" />
                  Expires on:{" "}
                  {new Date(subscription.expiryDate).toLocaleDateString("en-US", {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </p>
              </div>
              <div className="text-right">
                <span className="text-sm font-semibold text-brand">
                  {subscription.discountPercent}% OFF Every Order
                </span>
                <p className="text-[11px] text-muted-foreground">
                  Applied automatically at checkout
                </p>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <Button asChild size="sm" className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90 text-xs">
                <Link to="/subscriptions">
                  <Sparkles className="h-3.5 w-3.5 mr-1" /> Renew or Change Plan
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-6 space-y-3 bg-secondary/20 rounded-2xl border border-dashed border-border/80 p-6">
            <Sparkles className="h-8 w-8 text-brand mx-auto" />
            <div>
              <p className="font-semibold text-foreground">Save more with Flamebox Premium</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                Join our Monthly (5% OFF) or Yearly (2% OFF) plan for automatic discounts on every single order.
              </p>
            </div>
            <Button asChild size="sm" className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90">
              <Link to="/subscriptions">View Subscription Plans</Link>
            </Button>
          </div>
        )}
      </div>

      {/* Order History Section */}
      <div className="rounded-3xl border border-border bg-card p-6 md:p-8 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-brand" />
            <h2 className="font-display text-2xl font-bold">Your Order History</h2>
          </div>
          <span className="text-xs text-muted-foreground">
            {orders.length} order{orders.length === 1 ? "" : "s"}
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="text-center py-10 space-y-2">
            <UtensilsCrossed className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <p className="text-sm text-muted-foreground">No orders yet.</p>
            <Button asChild size="sm" className="rounded-full mt-2">
              <Link to="/menu">Explore Menu</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((ord) => {
              const items = Array.isArray(ord.items) ? ord.items : [];
              const payMethod = (ord.paymentMethod || ord.payment_method || "cod").toLowerCase();
              const isPaid = ord.paymentStatus === "paid";

              return (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-border/80 bg-secondary/20 p-4 space-y-3 hover:border-brand/40 transition"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-display font-bold text-foreground">
                        {ord.id}
                      </span>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                        <Clock className="h-3 w-3" />
                        {ord.created_at || ord.createdAt
                          ? new Date(ord.created_at || ord.createdAt).toLocaleString()
                          : "Recent"}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Payment Status Badge */}
                      {isPaid ? (
                        <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30 text-xs font-semibold">
                          💳 Paid (Card)
                        </Badge>
                      ) : ord.paymentStatus === "failed" ? (
                        <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-xs font-semibold">
                          ❌ Payment Failed
                        </Badge>
                      ) : payMethod === "cod" ? (
                        <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30 text-xs font-semibold">
                          💵 Cash on Delivery
                        </Badge>
                      ) : (
                        <Badge className="bg-muted text-muted-foreground text-xs font-semibold">
                          ⏳ Payment Pending
                        </Badge>
                      )}

                      {/* Order Status Badge */}
                      <Badge variant="outline" className="text-xs font-semibold">
                        {ord.status || "Pending"}
                      </Badge>
                    </div>
                  </div>

                  {/* Items summary */}
                  <div className="text-xs text-muted-foreground">
                    {items.map((i) => `${i.qty}x ${i.name}`).join(" · ")}
                  </div>

                  <div className="flex justify-between items-center pt-2 border-t border-border/60 text-sm font-semibold">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 rounded-full text-xs text-brand hover:text-brand hover:bg-brand/10 gap-1.5 px-3"
                      onClick={() => handleDownloadInvoice(ord.id)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download Invoice (PDF)</span>
                    </Button>
                    <div className="text-right">
                      <span className="text-muted-foreground mr-2 text-xs">Total</span>
                      <span className="text-brand font-display font-bold text-base">
                        ${Number(ord.total || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
