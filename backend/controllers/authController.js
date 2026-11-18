import User from "../models/User.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import {
  sendVerificationOtpEmail,
  sendPasswordResetOtpEmail,
} from "../services/emailService.js";

// ── Helpers ─────────────────────────────────────────────────────────────────

const OTP_EXPIRES_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 60 * 1000; // 60 seconds between resends
const MAX_OTP_ATTEMPTS = 5;

function generateToken(id) {
  return jwt.sign({ id }, process.env.JWT_SECRET || "fallback_secret", {
    expiresIn: "30d",
  });
}

function generateOtp() {
  // 6-digit: 100000 – 999999
  return String(crypto.randomInt(100000, 1000000));
}

function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

function userPayload(user) {
  return {
    id: user._id,
    email: user.email,
    full_name: user.full_name,
    role: user.role?.toLowerCase().trim() || "customer",
  };
}

/** Returns seconds remaining or 0 */
function cooldownRemaining(lastSentAt) {
  if (!lastSentAt) return 0;
  const elapsed = Date.now() - new Date(lastSentAt).getTime();
  return elapsed < OTP_COOLDOWN_MS
    ? Math.ceil((OTP_COOLDOWN_MS - elapsed) / 1000)
    : 0;
}

// ── Auth controllers ─────────────────────────────────────────────────────────

/**
 * POST /api/auth/signup
 * Creates user (isVerified=false) and sends verification OTP.
 * If email exists but unverified, resends OTP (respecting cooldown).
 * If email exists and verified, returns 409.
 */
export const registerUser = async (req, res) => {
  try {
    const { email: rawEmail, password, full_name } = req.body;

    if (!rawEmail || !password || !full_name) {
      return res
        .status(400)
        .json({ success: false, error: "Name, email, and password are required." });
    }
    if (password.length < 6) {
      return res
        .status(400)
        .json({ success: false, error: "Password must be at least 6 characters." });
    }

    const email = normalizeEmail(rawEmail);
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      if (existingUser.isVerified) {
        return res
          .status(409)
          .json({ success: false, error: "An account with this email already exists." });
      }

      // Unverified – resend OTP (respect cooldown)
      const wait = cooldownRemaining(existingUser.lastOtpSentAt);
      if (wait > 0) {
        return res.status(429).json({
          success: false,
          error: `Please wait ${wait} seconds before requesting a new code.`,
        });
      }

      const otp = generateOtp();
      const hash = await bcrypt.hash(otp, 10);

      // Send email BEFORE saving — fail early if email errors
      await sendVerificationOtpEmail({ email, name: existingUser.full_name, otp });

      existingUser.verificationCodeHash = hash;
      existingUser.verificationCodeExpires = new Date(Date.now() + OTP_EXPIRES_MS);
      existingUser.verificationAttempts = 0;
      existingUser.lastOtpSentAt = new Date();
      await existingUser.save();

      return res.status(200).json({
        success: true,
        message: "Verification code resent. Please check your email.",
        email,
      });
    }

    // New user
    const hashedPassword = await bcrypt.hash(password, 10);
    const otp = generateOtp();
    const hash = await bcrypt.hash(otp, 10);

    // Send email BEFORE saving
    await sendVerificationOtpEmail({ email, name: full_name, otp });

    const user = await User.create({
      email,
      password: hashedPassword,
      full_name,
      role: "customer",
      isVerified: false,
      verificationCodeHash: hash,
      verificationCodeExpires: new Date(Date.now() + OTP_EXPIRES_MS),
      verificationAttempts: 0,
      lastOtpSentAt: new Date(),
    });

    res.status(201).json({
      success: true,
      message: "Account created. Please check your email for the verification code.",
      email: user.email,
    });
  } catch (error) {
    console.error("[registerUser]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/auth/verify-email
 * Body: { email, otp }
 * On success: marks isVerified=true, returns login token (same shape as /login).
 */
export const verifyEmail = async (req, res) => {
  try {
    const { email: rawEmail, otp } = req.body;
    if (!rawEmail || !otp) {
      return res.status(400).json({ success: false, error: "Email and OTP are required." });
    }

    const email = normalizeEmail(rawEmail);
    const user = await User.findOne({ email });

    if (!user) {
      return res.status(400).json({ success: false, error: "Invalid code or email." });
    }
    if (user.isVerified) {
      return res.status(400).json({ success: false, error: "This account is already verified." });
    }
    if (!user.verificationCodeHash || !user.verificationCodeExpires) {
      return res
        .status(400)
        .json({ success: false, error: "No verification code found. Please request a new one." });
    }
    if (new Date() > user.verificationCodeExpires) {
      return res
        .status(400)
        .json({ success: false, error: "Code has expired. Please request a new one." });
    }
    if (user.verificationAttempts >= MAX_OTP_ATTEMPTS) {
      return res.status(429).json({
        success: false,
        error: "Too many attempts. Please request a new code.",
      });
    }

    const match = await bcrypt.compare(String(otp), user.verificationCodeHash);
    if (!match) {
      user.verificationAttempts += 1;
      await user.save();
      const remaining = MAX_OTP_ATTEMPTS - user.verificationAttempts;
      return res.status(400).json({
        success: false,
        error:
          remaining > 0
            ? `Incorrect code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
            : "Too many attempts. Please request a new code.",
      });
    }

    // Success – verify and clear OTP fields
    user.isVerified = true;
    user.verificationCodeHash = null;
    user.verificationCodeExpires = null;
    user.verificationAttempts = 0;
    user.lastOtpSentAt = null;
    await user.save();

    res.json({
      success: true,
      token: generateToken(user._id),
      user: userPayload(user),
    });
  } catch (error) {
    console.error("[verifyEmail]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/auth/resend-otp
 * Body: { email }
 */
export const resendOtp = async (req, res) => {
  try {
    const { email: rawEmail } = req.body;
    if (!rawEmail) {
      return res.status(400).json({ success: false, error: "Email is required." });
    }
    const email = normalizeEmail(rawEmail);
    const user = await User.findOne({ email });

    if (!user || user.isVerified) {
      // Don't reveal whether account exists
      return res.json({
        success: true,
        message: "If an unverified account exists, a new code has been sent.",
      });
    }

    const wait = cooldownRemaining(user.lastOtpSentAt);
    if (wait > 0) {
      return res.status(429).json({
        success: false,
        error: `Please wait ${wait} seconds before requesting a new code.`,
        retryAfter: wait,
      });
    }

    const otp = generateOtp();
    const hash = await bcrypt.hash(otp, 10);

    await sendVerificationOtpEmail({ email, name: user.full_name, otp });

    user.verificationCodeHash = hash;
    user.verificationCodeExpires = new Date(Date.now() + OTP_EXPIRES_MS);
    user.verificationAttempts = 0;
    user.lastOtpSentAt = new Date();
    await user.save();

    res.json({ success: true, message: "A new verification code has been sent to your email." });
  } catch (error) {
    console.error("[resendOtp]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/auth/login
 * Returns HTTP 403 with { isVerified: false, email } for unverified accounts.
 */
export const loginAdmin = async (req, res) => {
  try {
    const { email: rawEmail, password } = req.body;
    if (!rawEmail || !password) {
      return res.status(400).json({ success: false, error: "Missing email or password" });
    }

    const email = normalizeEmail(rawEmail);
    const user = await User.findOne({ email });

    if (!user) {
      console.warn(`[Login] User not found: ${email}`);
      return res.status(401).json({ success: false, error: "Invalid credentials" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      console.warn(`[Login] Wrong password: ${email}`);
      return res.status(401).json({ success: false, error: "Invalid credentials" });
    }

    // Block unverified users (treat users without the field as verified for backward compat)
    if (user.isVerified === false) {
      console.warn(`[Login] Unverified account: ${email}`);
      return res.status(403).json({
        success: false,
        isVerified: false,
        email: user.email,
        error: "Please verify your email before logging in.",
      });
    }

    const role = user.role?.toLowerCase().trim() || "customer";
    console.log(`[Login] Success: ${email}, role: ${role}`);

    res.json({
      success: true,
      token: generateToken(user._id),
      user: userPayload(user),
    });
  } catch (error) {
    console.error(`[Login] Error: ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * GET /api/auth/check
 */
export const checkAuth = async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ isAuthenticated: false });

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || "fallback_secret");
    const user = await User.findById(decoded.id).select("-password");
    if (!user) return res.status(401).json({ isAuthenticated: false });

    res.json({
      isAuthenticated: true,
      user: userPayload(user),
    });
  } catch (error) {
    res.status(401).json({ isAuthenticated: false });
  }
};

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 * Always returns the same message to prevent account enumeration.
 */
export const forgotPassword = async (req, res) => {
  const SAFE_MSG = "If an account with this email exists, a code has been sent.";
  try {
    const { email: rawEmail } = req.body;
    if (!rawEmail) {
      return res.status(400).json({ success: false, error: "Email is required." });
    }
    const email = normalizeEmail(rawEmail);
    const user = await User.findOne({ email });

    // Always respond the same way
    if (!user || !user.isVerified) {
      return res.json({ success: true, message: SAFE_MSG });
    }

    const wait = cooldownRemaining(user.lastResetSentAt);
    if (wait > 0) {
      // Still return same message to avoid timing attacks, but include retryAfter
      return res.json({ success: true, message: SAFE_MSG, retryAfter: wait });
    }

    const otp = generateOtp();
    const hash = await bcrypt.hash(otp, 10);

    await sendPasswordResetOtpEmail({ email, name: user.full_name, otp });

    user.resetCodeHash = hash;
    user.resetCodeExpires = new Date(Date.now() + OTP_EXPIRES_MS);
    user.resetAttempts = 0;
    user.lastResetSentAt = new Date();
    await user.save();

    res.json({ success: true, message: SAFE_MSG });
  } catch (error) {
    console.error("[forgotPassword]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};

/**
 * POST /api/auth/reset-password
 * Body: { email, otp, newPassword }
 */
export const resetPassword = async (req, res) => {
  try {
    const { email: rawEmail, otp, newPassword } = req.body;
    if (!rawEmail || !otp || !newPassword) {
      return res
        .status(400)
        .json({ success: false, error: "Email, OTP, and new password are required." });
    }
    if (newPassword.length < 6) {
      return res
        .status(400)
        .json({ success: false, error: "Password must be at least 6 characters." });
    }

    const email = normalizeEmail(rawEmail);
    const user = await User.findOne({ email });

    if (!user || !user.isVerified) {
      return res.status(400).json({ success: false, error: "Invalid request." });
    }
    if (!user.resetCodeHash || !user.resetCodeExpires) {
      return res
        .status(400)
        .json({ success: false, error: "No reset code found. Please request a new one." });
    }
    if (new Date() > user.resetCodeExpires) {
      return res
        .status(400)
        .json({ success: false, error: "Code has expired. Please request a new one." });
    }
    if (user.resetAttempts >= MAX_OTP_ATTEMPTS) {
      return res
        .status(429)
        .json({ success: false, error: "Too many attempts. Please request a new code." });
    }

    const match = await bcrypt.compare(String(otp), user.resetCodeHash);
    if (!match) {
      user.resetAttempts += 1;
      await user.save();
      const remaining = MAX_OTP_ATTEMPTS - user.resetAttempts;
      return res.status(400).json({
        success: false,
        error:
          remaining > 0
            ? `Incorrect code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`
            : "Too many attempts. Please request a new code.",
      });
    }

    // Valid OTP – update password and clear reset fields
    user.password = await bcrypt.hash(newPassword, 10);
    user.resetCodeHash = null;
    user.resetCodeExpires = null;
    user.resetAttempts = 0;
    user.lastResetSentAt = null;
    await user.save();

    res.json({ success: true, message: "Password updated successfully. You can now log in." });
  } catch (error) {
    console.error("[resetPassword]", error.message);
    res.status(500).json({ success: false, error: error.message });
  }
};
