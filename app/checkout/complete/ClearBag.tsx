"use client";

import { useEffect } from "react";
import { useStore } from "@/components/StoreShell";

/** Empties the bag once a payment is confirmed. */
export function ClearBag() {
  const { clearCart } = useStore();
  useEffect(() => clearCart(), [clearCart]);
  return null;
}
