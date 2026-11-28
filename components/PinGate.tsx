"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { ClaudeLogo } from "@/components/ClaudeLogo";

interface PinGateProps {
  initialError?: string | null;
  onUnlock: (pin: string) => void;
}

export function PinGate({ initialError = null, onUnlock }: PinGateProps) {
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedPin = pin.trim();

    if (!cleanedPin) {
      setError("Please enter the family PIN.");
      return;
    }

    setIsVerifying(true);
    setError(null);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-family-pin": cleanedPin,
        },
        body: JSON.stringify({
          pin: cleanedPin,
          verifyOnly: true,
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(data.error ?? "Incorrect PIN. Please try again.");
        setIsVerifying(false);
        return;
      }

      onUnlock(cleanedPin);
    } catch {
      setError("Network error. Please check your connection and try again.");
      setIsVerifying(false);
    }
  }

  return (
    <main className="flex h-dvh w-full items-center justify-center bg-[#1E1E1D] px-4 text-[#ECEBE4]">
      <div className="w-full max-w-sm rounded-3xl border border-[#383733] bg-[#262624] p-7 shadow-2xl sm:p-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D97757]/12 text-[#D97757]">
            <ClaudeLogo className="h-7 w-7" />
          </div>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-[#FAF9F5]">
            Family AI
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#9C9A92]">
            Enter your family PIN to continue. You only need to enter it once on
            this device.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="family-pin"
              className="mb-1.5 block text-xs font-medium tracking-wide text-[#9C9A92]"
            >
              Family PIN
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7D7B74]" />
              <input
                id="family-pin"
                type={showPin ? "text" : "password"}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                autoFocus
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="••••"
                disabled={isVerifying}
                className="w-full rounded-2xl border border-[#3E3D39] bg-[#1E1E1D] py-3 pl-10 pr-11 text-center text-lg tracking-[0.35em] text-[#FAF9F5] placeholder:tracking-widest placeholder:text-[#5C5B56] focus:border-[#D97757] focus:outline-none focus:ring-2 focus:ring-[#D97757]/20 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPin((prev) => !prev)}
                aria-label={showPin ? "Hide PIN" : "Show PIN"}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#9C9A92] transition hover:text-[#FAF9F5]"
              >
                {showPin ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-2xl border border-[#D9534F]/30 bg-[#D9534F]/10 px-3.5 py-2.5 text-center text-sm text-[#F29B98]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isVerifying || pin.trim().length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D97757] px-4 py-3 text-sm font-medium text-[#FAF9F5] transition hover:bg-[#E08466] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Verifying...
              </>
            ) : (
              "Continue"
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
