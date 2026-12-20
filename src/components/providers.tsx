"use client";

import { Toaster } from "sonner";
import { BookingProvider } from "@/components/booking/booking-provider";
import { LuxeProvider } from "@/lib/store";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LuxeProvider>
      <BookingProvider>
        {children}
        <Toaster
          position="bottom-center"
          theme="dark"
          toastOptions={{
            style: {
              background: "oklch(0.215 0.006 80)",
              border: "1px solid oklch(1 0 0 / 12%)",
              color: "oklch(0.965 0.002 80)",
              fontFamily: "var(--font-vazirmatn), sans-serif",
            },
          }}
        />
      </BookingProvider>
    </LuxeProvider>
  );
}
