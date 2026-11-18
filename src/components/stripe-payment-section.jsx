import React, { useState, useEffect } from "react";
import {
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import { Lock, AlertCircle, RefreshCw } from "lucide-react";

export default function StripePaymentSection({
  orderId,
  total,
  onSuccess,
  onError,
  isProcessing,
  setIsProcessing,
  triggerRef,
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [errorMessage, setErrorMessage] = useState("");
  const [elementReady, setElementReady] = useState(false);

  // Expose the submit trigger to the parent component via triggerRef
  useEffect(() => {
    if (triggerRef) {
      triggerRef.current = async () => {
        if (!stripe || !elements) {
          return { error: "Stripe has not initialized yet. Please wait a moment." };
        }

        setIsProcessing(true);
        setErrorMessage("");

        try {
          const returnUrl = `${window.location.origin}/payment-success?orderId=${orderId}`;

          const { error, paymentIntent } = await stripe.confirmPayment({
            elements,
            redirect: "if_required",
            confirmParams: {
              return_url: returnUrl,
            },
          });

          if (error) {
            const msg = error.message || "Payment could not be processed.";
            setErrorMessage(msg);
            if (onError) onError(msg);
            setIsProcessing(false);
            return { error: msg };
          }

          if (paymentIntent && paymentIntent.status === "succeeded") {
            if (onSuccess) {
              await onSuccess(paymentIntent);
            }
            return { success: true, paymentIntent };
          }

          if (
            paymentIntent &&
            (paymentIntent.status === "requires_action" ||
              paymentIntent.status === "processing")
          ) {
            // Handled via redirect to returnUrl
            return { success: true };
          }

          setIsProcessing(false);
          return { success: false };
        } catch (err) {
          console.error("[Stripe] Payment exception:", err);
          const msg = err.message || "An unexpected error occurred during card payment.";
          setErrorMessage(msg);
          if (onError) onError(msg);
          setIsProcessing(false);
          return { error: msg };
        }
      };
    }

    return () => {
      if (triggerRef) triggerRef.current = null;
    };
  }, [stripe, elements, orderId, onSuccess, onError, setIsProcessing, triggerRef]);

  return (
    <div className="mt-4 space-y-3">
      <div className="relative rounded-2xl border border-border/80 bg-background/60 p-4 shadow-sm">
        {!elementReady && (
          <div className="flex items-center justify-center py-6 text-sm text-muted-foreground gap-2">
            <RefreshCw className="h-4 w-4 animate-spin text-brand" />
            <span>Loading secure card inputs...</span>
          </div>
        )}
        <PaymentElement
          id="payment-element"
          onReady={() => setElementReady(true)}
          options={{
            layout: "tabs",
          }}
        />
      </div>

      {errorMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground pt-1">
        <span className="flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 text-brand" />
          <span>Stripe 256-bit SSL encrypted</span>
        </span>
        <span className="text-[11px] text-muted-foreground/80">
          Order ID: <strong className="text-foreground">{orderId}</strong>
        </span>
      </div>
    </div>
  );
}

