import { createContext, useContext, useEffect, useState } from "react";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

const AuthContext = createContext({
  session: null,
  user: null,
  loading: true,
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
  verifyEmail: async () => {},
  resendOtp: async () => {},
  forgotPassword: async () => {},
  resetPassword: async () => {},
  updatePassword: async () => {},
});

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem("flamebox_token");
      if (!token) {
        setSession(null);
        setUser(null);
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`${API_BASE}/api/auth/check`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          if (data.isAuthenticated) {
            setSession({ user: data.user, access_token: token });
            setUser(data.user);
          } else {
            localStorage.removeItem("flamebox_token");
            setSession(null);
            setUser(null);
          }
        } else {
          localStorage.removeItem("flamebox_token");
          setSession(null);
          setUser(null);
        }
      } catch (_) {
        setSession(null);
        setUser(null);
      }
      setLoading(false);
    };
    checkAuth();
  }, []);

  const signIn = async (email, password) => {
    const res = await fetch(`${API_BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();

    // Unverified account – bubble up so the login page can redirect
    if (res.status === 403 && data.isVerified === false) {
      return { data: null, error: null, unverified: true, email: data.email };
    }

    if (res.ok && data.success) {
      localStorage.setItem("flamebox_token", data.token);
      setSession({ user: data.user, access_token: data.token });
      setUser(data.user);
      return { data: { user: data.user }, error: null };
    }
    return { data: null, error: new Error(data.error || "Login failed") };
  };

  /**
   * signUp now returns { data, error, email } WITHOUT logging the user in.
   * The caller must redirect to /verify-email.
   */
  const signUp = async (email, password, fullName) => {
    const res = await fetch(`${API_BASE}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, full_name: fullName }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      return { data: { email: data.email }, error: null };
    }
    return { data: null, error: new Error(data.error || "Signup failed") };
  };

  /**
   * Verify the email OTP. On success, logs the user in.
   */
  const verifyEmail = async (email, otp) => {
    const res = await fetch(`${API_BASE}/api/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      localStorage.setItem("flamebox_token", data.token);
      setSession({ user: data.user, access_token: data.token });
      setUser(data.user);
      return { data: { user: data.user }, error: null };
    }
    return { data: null, error: new Error(data.error || "Verification failed") };
  };

  const resendOtp = async (email) => {
    const res = await fetch(`${API_BASE}/api/auth/resend-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (res.ok && data.success) return { data, error: null };
    return { data: null, error: new Error(data.error || "Failed to resend code") };
  };

  const forgotPassword = async (email) => {
    const res = await fetch(`${API_BASE}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json();
    if (res.ok && data.success) return { data, error: null };
    return { data: null, error: new Error(data.error || "Failed to send reset code") };
  };

  const resetPassword = async (email, otp, newPassword) => {
    const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, otp, newPassword }),
    });
    const data = await res.json();
    if (res.ok && data.success) return { data, error: null };
    return { data: null, error: new Error(data.error || "Failed to reset password") };
  };

  const signOut = async () => {
    localStorage.removeItem("flamebox_token");
    setSession(null);
    setUser(null);
    return { error: null };
  };

  /** Legacy stub — no longer used in the new flow */
  const updatePassword = async () => ({ error: null });

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        loading,
        signIn,
        signUp,
        signOut,
        verifyEmail,
        resendOtp,
        forgotPassword,
        resetPassword,
        updatePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
