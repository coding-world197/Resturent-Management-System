import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    full_name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { type: String, default: "customer" },
    is_active: { type: Boolean, default: true },
    phone: { type: String },
    address: { type: String },
    avatar_url: { type: String },

    // ── Email verification ──────────────────────────────────────────────────
    isVerified: { type: Boolean, default: false },
    verificationCodeHash: { type: String, default: null },
    verificationCodeExpires: { type: Date, default: null },
    verificationAttempts: { type: Number, default: 0 },
    lastOtpSentAt: { type: Date, default: null },

    // ── Password reset ──────────────────────────────────────────────────────
    resetCodeHash: { type: String, default: null },
    resetCodeExpires: { type: Date, default: null },
    resetAttempts: { type: Number, default: 0 },
    lastResetSentAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model("User", UserSchema);
