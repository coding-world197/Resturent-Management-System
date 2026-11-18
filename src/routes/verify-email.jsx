
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, useEffect, useRef, useCallback } from "react";
import { Flame } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { useAuth } from "@/lib/auth-context";
import { toast } from "sonner";

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search) => ({
    email: typeof search.email === "string" ? search.email : "",
  }),
  component: VerifyEmail,
});

const RESEND_COOLDOWN = 60;

function VerifyEmail() {
  const { verifyEmail, resendOtp } = useAuth();
  const router = useRouter();
  const { email } = Route.useSearch();

  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [countdown, setCountdown] = useState(RESEND_COOLDOWN);
  const [error, setError] = useState("");

  const intervalRef = useRef(null);

  // Redirect if email is missing
  useEffect(() => {
    if (!email) {
      router.navigate({ to: "/signup" });
    }
  }, [email, router]);

  // FIX: Declare startCountdown BEFORE using it in useEffect
  const startCountdown = useCallback(() => {
    setCountdown(RESEND_COOLDOWN);

    clearInterval(intervalRef.current);

    intervalRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
          return 0;
        }

        return c - 1;
      });
    }, 1000);
  }, []);

  // Start countdown on mount
  useEffect(() => {
    startCountdown();

    return () => {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [startCountdown]);

  // Verify OTP
  const handleVerify = async (e) => {
    e.preventDefault();

    if (otp.length !== 6) {
      setError("Please enter the 6-digit code.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      const { data, error: err } = await verifyEmail(email, otp);

      if (err) throw err;

      toast.success("Email verified! You are now logged in.");

      router.navigate({ to: "/" });
    } catch (err) {
      setError(err.message || "Verification failed. Please try again.");
      setOtp("");
    } finally {
      setLoading(false);
    }
  };

  // Resend OTP
  const handleResend = async () => {
    if (countdown > 0 || resendLoading) return;

    setResendLoading(true);
    setError("");

    try {
      const { error: err } = await resendOtp(email);

      if (err) throw err;

      toast.success("A new code has been sent to your email.");

      startCountdown();
      setOtp("");
    } catch (err) {
      toast.error(err.message || "Failed to resend code.");
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <div className="flex min-h-[85vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-lg">

        <div className="flex flex-col items-center mb-8">
          <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary text-primary-foreground mb-4">
            <Flame className="h-6 w-6" />
          </div>

          <h1 className="font-display text-3xl font-bold">
            Verify your email
          </h1>

          <p className="text-muted-foreground mt-2 text-sm text-center">
            We sent a 6-digit code to{" "}
            <span className="font-medium text-foreground">{email}</span>.
            Enter it below to activate your account.
          </p>
        </div>

        <form onSubmit={handleVerify} className="space-y-6">
          <div className="flex justify-center">
            <InputOTP
              maxLength={6}
              value={otp}
              onChange={(val) => {
                setOtp(val);
                setError("");
              }}
              disabled={loading}
            >
              <InputOTPGroup>
                <InputOTPSlot index={0} className="h-12 w-12 text-lg" />
                <InputOTPSlot index={1} className="h-12 w-12 text-lg" />
                <InputOTPSlot index={2} className="h-12 w-12 text-lg" />
                <InputOTPSlot index={3} className="h-12 w-12 text-lg" />
                <InputOTPSlot index={4} className="h-12 w-12 text-lg" />
                <InputOTPSlot index={5} className="h-12 w-12 text-lg" />
              </InputOTPGroup>
            </InputOTP>
          </div>

          {error && (
            <p className="text-sm text-destructive text-center">
              {error}
            </p>
          )}

          <Button
            type="submit"
            className="w-full h-11 bg-brand text-brand-foreground hover:bg-brand/90"
            disabled={loading || otp.length !== 6}
          >
            {loading ? "Verifying..." : "Verify Email"}
          </Button>
        </form>

        <div className="mt-6 text-center text-sm">
          <span className="text-muted-foreground">
            Didn't receive it?{" "}
          </span>

          <button
            type="button"
            onClick={handleResend}
            disabled={countdown > 0 || resendLoading}
            className="text-brand font-semibold hover:underline disabled:text-muted-foreground disabled:no-underline disabled:cursor-not-allowed"
          >
            {resendLoading
              ? "Sending..."
              : countdown > 0
                ? `Resend in ${countdown}s`
                : "Resend code"}
          </button>
        </div>

      </div>
    </div>
  );
}


// import { createFileRoute, useRouter } from "@tanstack/react-router";
// import { useState, useEffect, useRef, useCallback } from "react";
// import { Flame } from "lucide-react";
// import { Button } from "@/components/ui/button";
// import {
//   InputOTP,
//   InputOTPGroup,
//   InputOTPSlot,
// } from "@/components/ui/input-otp";
// import { useAuth } from "@/lib/auth-context";
// import { toast } from "sonner";

// export const Route = createFileRoute("/verify-email")({
//   validateSearch: (search) => ({
//     email: typeof search.email === "string" ? search.email : "",
//   }),
//   component: VerifyEmail,
// });

// const RESEND_COOLDOWN = 60; // seconds

// function VerifyEmail() {
//   const { verifyEmail, resendOtp } = useAuth();
//   const router = useRouter();
//   const { email } = Route.useSearch();

//   const [otp, setOtp] = useState("");
//   const [loading, setLoading] = useState(false);
//   const [resendLoading, setResendLoading] = useState(false);
//   const [countdown, setCountdown] = useState(RESEND_COOLDOWN);
//   const [error, setError] = useState("");
//   const intervalRef = useRef(null);

//   // Redirect away if no email provided
//   useEffect(() => {
//     if (!email) {
//       router.navigate({ to: "/signup" });
//     }
//   }, [email, router]);

//   // Start countdown on mount
//   useEffect(() => {
//     startCountdown();
//     return () => clearInterval(intervalRef.current);
//   }, [startCountdown]);

//   const startCountdown = useCallback(() => {
//     setCountdown(RESEND_COOLDOWN);
//     clearInterval(intervalRef.current);
//     intervalRef.current = setInterval(() => {
//       setCountdown((c) => {
//         if (c <= 1) {
//           clearInterval(intervalRef.current);
//           return 0;
//         }
//         return c - 1;
//       });
//     }, 1000);
//   }, []);

//   const handleVerify = async (e) => {
//     e.preventDefault();
//     if (otp.length !== 6) {
//       setError("Please enter the 6-digit code.");
//       return;
//     }

//     setError("");
//     setLoading(true);
//     try {
//       const { data, error: err } = await verifyEmail(email, otp);
//       if (err) throw err;

//       toast.success("Email verified! You are now logged in.");
//       router.navigate({ to: "/" });
//     } catch (err) {
//       setError(err.message || "Verification failed. Please try again.");
//       setOtp("");
//     } finally {
//       setLoading(false);
//     }
//   };

//   const handleResend = async () => {
//     if (countdown > 0) return;
//     setResendLoading(true);
//     setError("");
//     try {
//       const { error: err } = await resendOtp(email);
//       if (err) throw err;
//       toast.success("A new code has been sent to your email.");
//       startCountdown();
//       setOtp("");
//     } catch (err) {
//       toast.error(err.message || "Failed to resend code.");
//     } finally {
//       setResendLoading(false);
//     }
//   };

//   return (
//     <div className="flex min-h-[85vh] items-center justify-center p-4">
//       <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-lg">
//         <div className="flex flex-col items-center mb-8">
//           <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary text-primary-foreground mb-4">
//             <Flame className="h-6 w-6" />
//           </div>
//           <h1 className="font-display text-3xl font-bold">Verify your email</h1>
//           <p className="text-muted-foreground mt-2 text-sm text-center">
//             We sent a 6-digit code to{" "}
//             <span className="font-medium text-foreground">{email}</span>. Enter
//             it below to activate your account.
//           </p>
//         </div>

//         <form onSubmit={handleVerify} className="space-y-6">
//           <div className="flex justify-center">
//             <InputOTP
//               maxLength={6}
//               value={otp}
//               onChange={(val) => {
//                 setOtp(val);
//                 setError("");
//               }}
//               disabled={loading}
//             >
//               <InputOTPGroup>
//                 <InputOTPSlot index={0} className="h-12 w-12 text-lg" />
//                 <InputOTPSlot index={1} className="h-12 w-12 text-lg" />
//                 <InputOTPSlot index={2} className="h-12 w-12 text-lg" />
//                 <InputOTPSlot index={3} className="h-12 w-12 text-lg" />
//                 <InputOTPSlot index={4} className="h-12 w-12 text-lg" />
//                 <InputOTPSlot index={5} className="h-12 w-12 text-lg" />
//               </InputOTPGroup>
//             </InputOTP>
//           </div>

//           {error && (
//             <p className="text-sm text-destructive text-center">{error}</p>
//           )}

//           <Button
//             type="submit"
//             className="w-full h-11 bg-brand text-brand-foreground hover:bg-brand/90"
//             disabled={loading || otp.length !== 6}
//           >
//             {loading ? "Verifying..." : "Verify Email"}
//           </Button>
//         </form>

//         <div className="mt-6 text-center text-sm">
//           <span className="text-muted-foreground">Didn&apos;t receive it? </span>
//           <button
//             type="button"
//             onClick={handleResend}
//             disabled={countdown > 0 || resendLoading}
//             className="text-brand font-semibold hover:underline disabled:text-muted-foreground disabled:no-underline disabled:cursor-not-allowed"
//           >
//             {resendLoading
//               ? "Sending..."
//               : countdown > 0
//                 ? `Resend in ${countdown}s`
//                 : "Resend code"}
//           </button>
//         </div>
//       </div>
//     </div>
//   );
// }

