import React, { useState, useEffect } from "react";
import {
  Megaphone,
  Plus,
  Play,
  Pause,
  XCircle,
  Trash2,
  Send,
  Eye,
  Clock,
  Tag,
  Users,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api$/, "") ||
  "http://localhost:5000";

const DEFAULT_TEMPLATE = `<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; background: #fff7ed; margin: 0; padding: 20px; }
    .card { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
    .hero { background: linear-gradient(135deg, #ea580c, #c2410c); padding: 40px 24px; text-align: center; color: white; }
    .hero h1 { margin: 0 0 8px; font-size: 32px; font-weight: 800; }
    .body { padding: 32px 24px; color: #374151; line-height: 1.6; }
    .coupon-box { margin: 24px 0; padding: 20px; background: #fff7ed; border: 2px dashed #ea580c; border-radius: 12px; text-align: center; }
    .coupon-code { font-size: 28px; font-weight: 800; color: #ea580c; letter-spacing: 4px; }
    .btn { display: inline-block; background: #ea580c; color: #ffffff !important; padding: 14px 32px; border-radius: 9999px; text-decoration: none; font-weight: 700; font-size: 15px; margin-top: 16px; }
    .footer { background: #f9fafb; padding: 20px; text-align: center; font-size: 12px; color: #9ca3af; border-top: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hero">
      <div style="font-size: 40px; margin-bottom: 8px;">🔥</div>
      <h1>MEGA SALE IS LIVE!</h1>
      <p style="margin: 0; font-size: 16px; color: #fed7aa;">Get {{discountValue}}% OFF on all your favorite meals</p>
    </div>
    <div class="body">
      <h2 style="color: #111827; margin-top: 0;">Hi {{name}},</h2>
      <p>Treat yourself today! Use the exclusive promo coupon code below during checkout to claim your discount.</p>
      
      <div class="coupon-box">
        <div style="font-size: 12px; text-transform: uppercase; color: #9ca3af; margin-bottom: 4px;">Use Promo Code</div>
        <div class="coupon-code">{{promoCode}}</div>
        <div style="font-size: 12px; color: #6b7280; margin-top: 4px;">Valid for a limited time only!</div>
      </div>

      <div style="text-align: center;">
        <a href="http://localhost:5173/menu" class="btn">Order Now & Save</a>
      </div>
    </div>
    <div class="footer">
      <p>© Flamebox Restaurant · Delicious Moments Delivered</p>
      <p><a href="{{unsubscribeUrl}}" style="color: #ea580c;">Unsubscribe</a> from marketing emails</p>
    </div>
  </div>
</body>
</html>`;

export default function CampaignsTab() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState(null);
  const [testEmailOpen, setTestEmailOpen] = useState(false);
  const [testCampaignId, setTestCampaignId] = useState(null);
  const [testEmailInput, setTestEmailInput] = useState("");
  const [previewTab, setPreviewTab] = useState("editor"); // "editor" | "preview"

  // Form State
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    promoCode: "",
    discountType: "percentage",
    discountValue: 15,
    startDate: new Date().toISOString().slice(0, 16),
    endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
    scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 16),
    timezone: "Asia/Karachi",
    targetAudience: "all",
    emailSubject: "🔥 Flamebox Mega Sale: Flat 15% OFF your order!",
    emailContent: DEFAULT_TEMPLATE,
    batchSize: 500,
  });

  const fetchCampaigns = async () => {
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/campaigns`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setCampaigns(data.campaigns || []);
      }
    } catch (err) {
      console.error("Failed to fetch campaigns:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCampaigns();
    // Live polling for sending progress updates every 6 seconds
    const interval = setInterval(fetchCampaigns, 6000);
    return () => clearInterval(interval);
  }, []);

  const handleOpenCreate = () => {
    setEditingCampaign(null);
    setFormData({
      title: "",
      description: "",
      promoCode: "MEGA11",
      discountType: "percentage",
      discountValue: 15,
      startDate: new Date().toISOString().slice(0, 16),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
      scheduledAt: new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 16),
      timezone: "Asia/Karachi",
      targetAudience: "all",
      emailSubject: "🔥 Mega Sale Alert: Special discount waiting for you!",
      emailContent: DEFAULT_TEMPLATE,
      batchSize: 500,
    });
    setPreviewTab("editor");
    setIsModalOpen(true);
  };

  const handleSaveCampaign = async (e) => {
    e.preventDefault();
    if (!formData.title || !formData.emailSubject || !formData.emailContent) {
      toast.error("Please fill in Title, Email Subject, and Email Template.");
      return;
    }

    try {
      const token = localStorage.getItem("flamebox_token");
      const url = editingCampaign
        ? `${API_BASE}/api/campaigns/${editingCampaign._id}`
        : `${API_BASE}/api/campaigns`;
      const method = editingCampaign ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(formData),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save campaign");
      }

      toast.success(
        editingCampaign
          ? "Campaign updated successfully"
          : "Campaign created and scheduled!"
      );
      setIsModalOpen(false);
      fetchCampaigns();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleLaunchNow = async (id) => {
    if (!confirm("Are you sure you want to launch this campaign and send emails now?")) return;
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/campaigns/${id}/launch`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Campaign launched! Emails are being dispatched in batches.");
        fetchCampaigns();
      } else {
        toast.error(data.error || "Failed to launch campaign");
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handlePause = async (id) => {
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/campaigns/${id}/pause`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        toast.info("Campaign paused.");
        fetchCampaigns();
      } else {
        toast.error(data.error);
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleResume = async (id) => {
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/campaigns/${id}/resume`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Campaign resumed.");
        fetchCampaigns();
      } else {
        toast.error(data.error);
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCancel = async (id) => {
    if (!confirm("Are you sure you want to cancel this campaign? Sending will be stopped.")) return;
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/campaigns/${id}/cancel`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        toast.warning("Campaign cancelled.");
        fetchCampaigns();
      } else {
        toast.error(data.error);
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm("Are you sure you want to permanently delete this campaign?")) return;
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/campaigns/${id}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Campaign deleted.");
        fetchCampaigns();
      } else {
        toast.error(data.error);
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSendTestEmail = async () => {
    if (!testEmailInput || !testCampaignId) {
      toast.error("Please enter a valid email address.");
      return;
    }
    try {
      const token = localStorage.getItem("flamebox_token");
      const res = await fetch(`${API_BASE}/api/campaigns/${testCampaignId}/send-test`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ testEmail: testEmailInput }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(`Preview email sent to ${testEmailInput}! Check your inbox.`);
        setTestEmailOpen(false);
      } else {
        toast.error(data.error || "Failed to send test email");
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case "sending":
        return (
          <Badge className="bg-amber-500/15 text-amber-600 border-amber-500/30 animate-pulse">
            <RefreshCw className="h-3 w-3 mr-1 animate-spin" /> Sending Batches
          </Badge>
        );
      case "completed":
        return (
          <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
            <CheckCircle2 className="h-3 w-3 mr-1" /> Completed
          </Badge>
        );
      case "paused":
        return (
          <Badge className="bg-purple-500/15 text-purple-600 border-purple-500/30">
            <Pause className="h-3 w-3 mr-1" /> Paused
          </Badge>
        );
      case "cancelled":
        return (
          <Badge className="bg-destructive/15 text-destructive border-destructive/30">
            <XCircle className="h-3 w-3 mr-1" /> Cancelled
          </Badge>
        );
      case "scheduled":
        return (
          <Badge className="bg-blue-500/15 text-blue-600 border-blue-500/30">
            <Clock className="h-3 w-3 mr-1" /> Scheduled
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // Aggregated Stats
  const totalSentEmails = campaigns.reduce((acc, c) => acc + (c.stats?.sentCount || 0), 0);
  const activeOffersCount = campaigns.filter(
    (c) => c.status !== "cancelled" && new Date(c.endDate) >= new Date()
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Banner & Action */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-card border border-border p-6 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brand/10 text-brand">
              <Megaphone className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-2xl font-bold tracking-tight">
                Scheduled Offers & Campaigns
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Create scheduled mega sales (Daraz 11.11 style) and broadcast bulk emails to 100k+ users.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={fetchCampaigns}
            variant="outline"
            size="sm"
            className="rounded-full gap-1.5 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Button
            onClick={handleOpenCreate}
            size="sm"
            className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90 gap-1.5 shadow-md text-xs font-semibold"
          >
            <Plus className="h-4 w-4" /> New Campaign
          </Button>
        </div>
      </div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Total Campaigns</p>
          <p className="font-display text-2xl font-bold text-foreground mt-1">{campaigns.length}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Active Coupons</p>
          <p className="font-display text-2xl font-bold text-brand mt-1">{activeOffersCount}</p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Emails Broadcasted</p>
          <p className="font-display text-2xl font-bold text-emerald-600 mt-1">
            {totalSentEmails.toLocaleString()}
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium text-muted-foreground">Queue Mode</p>
          <p className="font-display text-sm font-semibold text-foreground mt-2 flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
            BullMQ / Redis
          </p>
        </div>
      </div>

      {/* Campaign List */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-12 text-center text-muted-foreground">
            <RefreshCw className="h-8 w-8 animate-spin mx-auto mb-2 text-brand" />
            Loading campaigns...
          </div>
        ) : campaigns.length === 0 ? (
          <div className="p-16 text-center rounded-3xl border border-dashed border-border bg-card space-y-3">
            <Megaphone className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <p className="font-display text-lg font-bold">No campaigns yet</p>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              Plan and schedule your first bulk email sale campaign with promo discounts and target audiences.
            </p>
            <Button
              onClick={handleOpenCreate}
              size="sm"
              className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90 mt-2"
            >
              <Plus className="h-4 w-4 mr-1" /> Create Campaign
            </Button>
          </div>
        ) : (
          campaigns.map((camp) => {
            const stats = camp.stats || {};
            const totalRec = stats.totalRecipients || 0;
            const sent = stats.sentCount || 0;
            const progressPercent = totalRec > 0 ? Math.min(100, Math.round((sent / totalRec) * 100)) : 0;

            return (
              <div
                key={camp._id}
                className="rounded-3xl border border-border bg-card p-6 shadow-sm hover:border-brand/40 transition space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-xl font-bold text-foreground">
                        {camp.title}
                      </h3>
                      {getStatusBadge(camp.status)}
                    </div>
                    {camp.description && (
                      <p className="text-xs text-muted-foreground mt-1 max-w-xl">
                        {camp.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {camp.promoCode && (
                      <div className="flex items-center gap-1.5 rounded-full bg-brand/10 border border-brand/20 px-3 py-1 text-xs font-bold text-brand">
                        <Tag className="h-3 w-3" />
                        {camp.promoCode} ({camp.discountValue}% OFF)
                      </div>
                    )}
                  </div>
                </div>

                {/* Progress bar for sending/completed */}
                {(camp.status === "sending" || camp.status === "completed" || camp.status === "paused") && (
                  <div className="rounded-2xl bg-secondary/40 p-4 border border-border/80 space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-foreground">
                        Progress: {sent.toLocaleString()} / {totalRec.toLocaleString()} sent
                      </span>
                      <span className="font-bold text-brand">{progressPercent}%</span>
                    </div>
                    <div className="w-full bg-secondary rounded-full h-2.5 overflow-hidden">
                      <div
                        className="bg-brand h-2.5 rounded-full transition-all duration-500"
                        style={{ width: `${progressPercent}%` }}
                      ></div>
                    </div>
                    <div className="flex justify-between text-[11px] text-muted-foreground pt-1">
                      <span>Failed: {stats.failedCount || 0}</span>
                      <span>Unsubscribed: {stats.unsubscribedCount || 0}</span>
                      <span>Queued Batches: {Math.ceil((stats.queuedCount || 0) / (camp.batchSize || 500))}</span>
                    </div>
                  </div>
                )}

                {/* Details Footer & Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-border/60 text-xs">
                  <div className="flex flex-wrap items-center gap-4 text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-brand" />
                      Scheduled: {new Date(camp.scheduledAt).toLocaleString()} ({camp.timezone || "Asia/Karachi"})
                    </span>
                    <span className="flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-brand" />
                      Audience: <strong className="text-foreground capitalize">{camp.targetAudience?.replace(/_/g, " ")}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Test Email */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-full text-xs gap-1 h-8"
                      onClick={() => {
                        setTestCampaignId(camp._id);
                        setTestEmailInput("");
                        setTestEmailOpen(true);
                      }}
                    >
                      <Send className="h-3 w-3" /> Test Email
                    </Button>

                    {/* Launch / Pause / Resume controls */}
                    {camp.status === "scheduled" && (
                      <Button
                        size="sm"
                        className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1 h-8"
                        onClick={() => handleLaunchNow(camp._id)}
                      >
                        <Play className="h-3 w-3" /> Launch Now
                      </Button>
                    )}

                    {camp.status === "sending" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        className="rounded-full text-xs gap-1 h-8"
                        onClick={() => handlePause(camp._id)}
                      >
                        <Pause className="h-3 w-3" /> Pause
                      </Button>
                    )}

                    {camp.status === "paused" && (
                      <Button
                        size="sm"
                        className="rounded-full bg-brand text-brand-foreground text-xs gap-1 h-8"
                        onClick={() => handleResume(camp._id)}
                      >
                        <Play className="h-3 w-3" /> Resume
                      </Button>
                    )}

                    {(camp.status === "scheduled" || camp.status === "sending" || camp.status === "paused") && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="rounded-full text-xs text-destructive hover:bg-destructive/10 border-destructive/30 h-8"
                        onClick={() => handleCancel(camp._id)}
                      >
                        <XCircle className="h-3 w-3 mr-1" /> Cancel
                      </Button>
                    )}

                    {camp.status !== "sending" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="rounded-full text-xs text-muted-foreground hover:text-destructive h-8 px-2"
                        onClick={() => handleDelete(camp._id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Campaign Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-bold flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-brand" />
              {editingCampaign ? "Edit Campaign" : "Create Scheduled Offer Campaign"}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveCampaign} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="camp-title">Campaign Title *</Label>
                <Input
                  id="camp-title"
                  placeholder="e.g. 11.11 Mega Sale Weekend"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="camp-promo">Promo Coupon Code</Label>
                <Input
                  id="camp-promo"
                  placeholder="e.g. MEGA11"
                  value={formData.promoCode}
                  onChange={(e) =>
                    setFormData({ ...formData, promoCode: e.target.value.toUpperCase() })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="camp-dtype">Discount Type</Label>
                <select
                  id="camp-dtype"
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm"
                  value={formData.discountType}
                  onChange={(e) => setFormData({ ...formData, discountType: e.target.value })}
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount ($)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="camp-dval">Discount Value *</Label>
                <Input
                  id="camp-dval"
                  type="number"
                  min="1"
                  max="100"
                  value={formData.discountValue}
                  onChange={(e) =>
                    setFormData({ ...formData, discountValue: Number(e.target.value) })
                  }
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="camp-aud">Target Audience</Label>
                <select
                  id="camp-aud"
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm"
                  value={formData.targetAudience}
                  onChange={(e) => setFormData({ ...formData, targetAudience: e.target.value })}
                >
                  <option value="all">All Registered Customers</option>
                  <option value="active_users">Active Users Only</option>
                  <option value="ordered_last_30_days">Ordered in Last 30 Days</option>
                  <option value="ordered_last_90_days">Ordered in Last 90 Days</option>
                  <option value="subscribers">Flamebox Subscribers</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="camp-sched">Email Send Date-Time *</Label>
                <Input
                  id="camp-sched"
                  type="datetime-local"
                  value={formData.scheduledAt}
                  onChange={(e) => setFormData({ ...formData, scheduledAt: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="camp-start">Offer Start Date</Label>
                <Input
                  id="camp-start"
                  type="datetime-local"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="camp-end">Offer End Date (Expiry)</Label>
                <Input
                  id="camp-end"
                  type="datetime-local"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="camp-subj">Email Subject Line *</Label>
              <Input
                id="camp-subj"
                placeholder="Subject of the email sent to customers"
                value={formData.emailSubject}
                onChange={(e) => setFormData({ ...formData, emailSubject: e.target.value })}
                required
              />
            </div>

            {/* Template Editor / Preview Toggle */}
            <div className="space-y-2 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Label>Email Content Template</Label>
                  <div className="flex rounded-lg border border-border p-0.5 text-xs">
                    <button
                      type="button"
                      className={`px-3 py-1 rounded-md transition ${previewTab === "editor" ? "bg-brand text-brand-foreground font-semibold" : "text-muted-foreground"}`}
                      onClick={() => setPreviewTab("editor")}
                    >
                      HTML Editor
                    </button>
                    <button
                      type="button"
                      className={`px-3 py-1 rounded-md transition ${previewTab === "preview" ? "bg-brand text-brand-foreground font-semibold" : "text-muted-foreground"}`}
                      onClick={() => setPreviewTab("preview")}
                    >
                      <Eye className="h-3 w-3 inline mr-1" /> Live Preview
                    </button>
                  </div>
                </div>

                <div className="text-[11px] text-muted-foreground">
                  Variables: <code>{"{{name}}"}</code>, <code>{"{{promoCode}}"}</code>, <code>{"{{discountValue}}"}</code>, <code>{"{{unsubscribeUrl}}"}</code>
                </div>
              </div>

              {previewTab === "editor" ? (
                <Textarea
                  rows={8}
                  className="font-mono text-xs"
                  value={formData.emailContent}
                  onChange={(e) => setFormData({ ...formData, emailContent: e.target.value })}
                  placeholder="Enter HTML email template..."
                />
              ) : (
                <div className="rounded-xl border border-border bg-white p-3 max-h-96 overflow-y-auto">
                  <iframe
                    title="Email Preview"
                    srcDoc={formData.emailContent
                      .replace(/{{name}}/g, "John Doe")
                      .replace(/{{promoCode}}/g, formData.promoCode || "MEGA11")
                      .replace(/{{discountValue}}/g, String(formData.discountValue || 15))
                      .replace(/{{unsubscribeUrl}}/g, "#")}
                    className="w-full h-80 border-0"
                  />
                </div>
              )}
            </div>

            <DialogFooter className="pt-4">
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => setIsModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
              >
                {editingCampaign ? "Save Changes" : "Schedule Campaign"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Test Email Prompt Dialog */}
      <Dialog open={testEmailOpen} onOpenChange={setTestEmailOpen}>
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold flex items-center gap-2">
              <Send className="h-5 w-5 text-brand" /> Send Test Email Preview
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-xs text-muted-foreground">
              Send a test version of this campaign's email with sample values to your email address before broadcasting it to customers.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="test-email-in">Recipient Email Address</Label>
              <Input
                id="test-email-in"
                type="email"
                placeholder="your.email@example.com"
                value={testEmailInput}
                onChange={(e) => setTestEmailInput(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setTestEmailOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="rounded-full bg-brand text-brand-foreground hover:bg-brand/90 font-semibold"
              onClick={handleSendTestEmail}
            >
              Send Test Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
