import { afterEach, describe, expect, it, vi } from "vitest";
import { signSessionToken, verifySessionToken } from "../src/lib/auth";
import { callBotBridge } from "../src/lib/bridge";

describe("auth session tokens & secret hardening", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("signs and verifies a valid session token", () => {
    process.env.SESSION_SECRET = "test_secret_value_for_unit_tests_32chars";
    const token = signSessionToken({
      userId: 42,
      sessionVersion: 3,
      exp: Date.now() + 60_000,
    });
    const parsed = verifySessionToken(token);
    expect(parsed).not.toBeNull();
    expect(parsed?.userId).toBe(42);
    expect(parsed?.sessionVersion).toBe(3);
  });

  it("rejects expired, tampered, or missing tokens", () => {
    process.env.SESSION_SECRET = "test_secret_value_for_unit_tests_32chars";
    const expired = signSessionToken({
      userId: 1,
      sessionVersion: 1,
      exp: Date.now() - 1000,
    });
    expect(verifySessionToken(expired)).toBeNull();

    const valid = signSessionToken({
      userId: 1,
      sessionVersion: 1,
      exp: Date.now() + 60_000,
    });
    const [payload, sig] = valid.split(".");
    const tampered = `${payload}.${sig.slice(0, -1)}${sig.endsWith("a") ? "b" : "a"}`;
    expect(verifySessionToken(tampered)).toBeNull();
    expect(verifySessionToken(undefined)).toBeNull();
  });

  it("throws in production when SESSION_SECRET is missing or insecure", () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    delete process.env.SESSION_SECRET;
    expect(() =>
      signSessionToken({ userId: 1, sessionVersion: 1, exp: Date.now() + 60_000 })
    ).toThrow(/SESSION_SECRET/);

    process.env.SESSION_SECRET = "dev_insecure_session_secret_change_me";
    expect(() =>
      signSessionToken({ userId: 1, sessionVersion: 1, exp: Date.now() + 60_000 })
    ).toThrow(/SESSION_SECRET/);

    process.env.SESSION_SECRET = "change_me_random_32_plus_chars_session_secret";
    expect(() =>
      signSessionToken({ userId: 1, sessionVersion: 1, exp: Date.now() + 60_000 })
    ).toThrow(/SESSION_SECRET/);
  });

  it("throws in production when INTERNAL_BRIDGE_SECRET is missing or placeholder", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    delete process.env.INTERNAL_BRIDGE_SECRET;
    await expect(callBotBridge("/health", "GET")).rejects.toThrow(/INTERNAL_BRIDGE_SECRET/);

    process.env.INTERNAL_BRIDGE_SECRET = "change_me_random_32_plus_chars_bridge_secret";
    await expect(callBotBridge("/health", "GET")).rejects.toThrow(/INTERNAL_BRIDGE_SECRET/);
  });
});
