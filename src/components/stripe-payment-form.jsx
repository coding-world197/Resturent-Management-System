import React, { useState } from "react";
import {
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import { Button } from "@/components/ui/button";
import { Lock, AlertCircle, RefreshCw } from "lucide-react";

export default function StripePaymentForm({
  orderId,
  total,
  onSuccess,
  onError,
  isProcessing,
  setIsProcessing,
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();

    if (!stripe || !elements) {
      // Stripe.js has not yet loaded
      return;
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
        // Show error to customer (e.g. card declined, insufficient funds)
        const msg = error.message || "Your payment could not be processed.";
        setErrorMessage(msg);
        if (onError) onError(msg);
        setIsProcessing(false);
      } else if (paymentIntent && paymentIntent.status === "succeeded") {
        // Payment succeeded without redirect (normal card flow)
        if (onSuccess) {
          await onSuccess(paymentIntent);
        }
      } else if (
        paymentIntent &&
        (paymentIntent.status === "requires_action" ||
          paymentIntent.status === "processing")
      ) {
        // Handled by return_url redirect if required
        setIsProcessing(false);
      } else {
        setIsProcessing(false);
      }
    } catch (err) {
      console.error("[StripePaymentForm] Payment exception:", err);
      const msg = err.message || "An unexpected error occurred during payment.";
      setErrorMessage(msg);
      if (onError) onError(msg);
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Stripe Payment Element handles Card Number, Expiry, CVC, ZIP automatically */}
      <div className="rounded-2xl border border-border/80 bg-background/50 p-4 shadow-inner">
        <PaymentElement
          id="payment-element"
          options={{
            layout: "tabs",
          }}
        />
      </div>

      {errorMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <Lock className="h-3.5 w-3.5 text-brand" />
        <span>End-to-end 256-bit encrypted via Stripe</span>
      </div>
    </div>
  );
}

