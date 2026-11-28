import crypto from "node:crypto";

export function isValidPin(providedPin: string, expectedPin: string): boolean {
  const providedBuf = Buffer.from(providedPin.trim(), "utf8");
  const expectedBuf = Buffer.from(expectedPin.trim(), "utf8");

  if (providedBuf.length === 0 || providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

