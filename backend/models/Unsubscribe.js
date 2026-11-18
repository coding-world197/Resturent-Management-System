import mongoose from "mongoose";

const UnsubscribeSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    reason: {
      type: String,
      default: "User opted out",
    },
    token: {
      type: String,
      required: true,
    },
    unsubscribedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Unsubscribe", UnsubscribeSchema);
