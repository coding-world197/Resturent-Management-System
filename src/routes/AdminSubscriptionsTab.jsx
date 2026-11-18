import React, { useState, useEffect } from "react";
import {
  Crown,
  Users,
  TrendingUp,
  Clock,
  Sparkles,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
  "http://localhost:5000";

export default function AdminSubscriptionsTab({ toast }) {
  const [subscriptions, setSubscriptions] = useState([]);
  const [stats, setStats] = useState({
    totalSubscribers: 0,
    activeMonthly: 0,
    activeYearly: 0,
    expiredCount: 0,
    totalRevenue: 0,
    totalDiscountsGiven: 0,
  });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [planFilter, setPlanFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const fetchData = async () => {
    setLoading(true);
    const token = localStorage.getItem("flamebox_token");
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      const [subsRes, statsRes] = await Promise.all([
        fetch(`${API_BASE}/api/subscriptions/all`, { headers }),
        fetch(`${API_BASE}/api/subscriptions/stats`, { headers }),
      ]);

      if (subsRes.ok) {
        const subsData = await subsRes.json();
        if (subsData.success) {
          setSubscriptions(subsData.subscriptions || []);
        }
      }

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        if (statsData.success) {
          setStats(statsData.stats);
        }
      }
    } catch (err) {
      console.error("Failed to fetch subscription data:", err);
      toast?.error?.("Failed to load subscription data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filteredSubs = subscriptions.filter((sub) => {
    const user = sub.userId || {};
    const name = (user.full_name || "").toLowerCase();
    const email = (user.email || "").toLowerCase();
    const term = searchTerm.toLowerCase();

    const matchesSearch = name.includes(term) || email.includes(term);
    const matchesPlan = planFilter === "all" || sub.plan === planFilter;
    const matchesStatus = statusFilter === "all" || sub.status === statusFilter;

    return matchesSearch && matchesPlan && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl md:text-3xl font-bold flex items-center gap-2">
            <Crown className="h-7 w-7 text-brand" /> Subscription Management
          </h2>
          <p className="text-muted-foreground text-sm">
            Monitor subscribers, recurring plans, and discount redemptions.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={fetchData}
          disabled={loading}
          className="rounded-full gap-2"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh Data
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="rounded-3xl border-border bg-card p-5 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Active Subscribers
            </span>
            <Users className="h-4 w-4 text-brand" />
          </div>
          <div className="text-2xl font-display font-bold text-foreground">
            {stats.totalSubscribers}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {stats.activeMonthly} Monthly · {stats.activeYearly} Yearly
          </p>
        </Card>

        <Card className="rounded-3xl border-border bg-card p-5 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Subscription Revenue
            </span>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-display font-bold text-emerald-500">
            Rs. {stats.totalRevenue.toFixed(2)}
          </div>
          <p className="text-[11px] text-muted-foreground">Total plans purchased</p>
        </Card>

        <Card className="rounded-3xl border-border bg-card p-5 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Customer Discounts Given
            </span>
            <Sparkles className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-display font-bold text-amber-500">
            Rs. {stats.totalDiscountsGiven.toFixed(2)}
          </div>
          <p className="text-[11px] text-muted-foreground">Automated order savings</p>
        </Card>

        <Card className="rounded-3xl border-border bg-card p-5 shadow-sm space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Expired Subscriptions
            </span>
            <Clock className="h-4 w-4 text-rose-500" />
          </div>
          <div className="text-2xl font-display font-bold text-rose-500">
            {stats.expiredCount}
          </div>
          <p className="text-[11px] text-muted-foreground">Need renewal</p>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-secondary/30 p-3 rounded-2xl border border-border">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by customer name or email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 h-9 rounded-xl text-xs bg-background"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="h-9 px-3 text-xs rounded-xl bg-background border border-border text-foreground font-medium"
          >
            <option value="all">All Plans</option>
            <option value="monthly">Monthly (5%)</option>
            <option value="yearly">Yearly (2%)</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs rounded-xl bg-background border border-border text-foreground font-medium"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
          </select>
        </div>
      </div>

      {/* Subscribers Table */}
      <div className="rounded-3xl border border-border bg-card overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary/40 border-b border-border text-xs uppercase tracking-wider text-muted-foreground font-semibold">
              <tr>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Plan & Price</th>
                <th className="py-3 px-4">Discount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Started</th>
                <th className="py-3 px-4">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {loading ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-muted-foreground">
                    <RefreshCw className="h-5 w-5 animate-spin mx-auto mb-2 text-brand" />
                    Loading subscriber records...
                  </td>
                </tr>
              ) : filteredSubs.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-muted-foreground">
                    No subscriptions found.
                  </td>
                </tr>
              ) : (
                filteredSubs.map((sub) => {
                  const isActive =
                    sub.status === "active" && new Date(sub.expiryDate) > new Date();
                  return (
                    <tr
                      key={sub._id}
                      className="hover:bg-secondary/20 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-foreground">
                          {sub.userId?.full_name || "Flamebox Customer"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {sub.userId?.email || "N/A"}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            className={
                              sub.plan === "monthly"
                                ? "bg-blue-500/15 text-blue-600 border-blue-500/30"
                                : "bg-purple-500/15 text-purple-600 border-purple-500/30"
                            }
                          >
                            {sub.plan === "monthly" ? "Monthly" : "Yearly"}
                          </Badge>
                          <span className="text-xs font-semibold text-foreground">
                            Rs. {sub.price}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-brand">
                          {sub.discountPercent}% OFF
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {isActive ? (
                          <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30 text-xs inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Active
                          </Badge>
                        ) : (
                          <Badge className="bg-rose-500/15 text-rose-600 border-rose-500/30 text-xs inline-flex items-center gap-1">
                            <XCircle className="h-3 w-3" /> Expired
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-muted-foreground">
                        {new Date(sub.startDate).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-xs text-muted-foreground">
                        {new Date(sub.expiryDate).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

