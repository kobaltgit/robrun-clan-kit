import { describe, expect, it } from "vitest";
import {
  calculateOperationPayout,
  formatDateTimeInputValue,
  formatOperationDateTime,
  getTimezoneOptions,
  OperationCompleteSchema,
  zonedDateTimeToIso,
} from "../src/index.js";

describe("timezone utilities", () => {
  it("converts zoned datetime-local string to accurate UTC ISO", () => {
    expect(zonedDateTimeToIso("2026-12-06T21:00", "Europe/Moscow")).toBe(
      "2026-12-06T18:00:00.000Z"
    );
    expect(zonedDateTimeToIso("2026-12-06T19:30", "Europe/Kyiv")).toBe(
      "2026-12-06T17:30:00.000Z"
    );
    expect(zonedDateTimeToIso("2026-07-15T19:30", "Europe/Kyiv")).toBe(
      "2026-07-15T16:30:00.000Z"
    );
    expect(zonedDateTimeToIso("2026-12-06T15:00", "UTC")).toBe("2026-12-06T15:00:00.000Z");
  });

  it("formats Date into YYYY-MM-DDTHH:mm in target timezone", () => {
    const d = new Date("2026-12-06T15:19:00.000Z");
    expect(formatDateTimeInputValue(d, "Europe/Moscow")).toBe("2026-12-06T18:19");
    expect(formatDateTimeInputValue(d, "Europe/Kyiv")).toBe("2026-12-06T17:19");
    expect(formatDateTimeInputValue(d, "UTC")).toBe("2026-12-06T15:19");
  });

  it("includes detected timezone first and formats display timestamp with offset", () => {
    const opts = getTimezoneOptions("Asia/Tokyo");
    expect(opts[0]?.id).toBe("Asia/Tokyo");
    const formatted = formatOperationDateTime("2026-12-06T18:00:00.000Z", "ru", "Europe/Moscow");
    expect(formatted).toContain("21:00");
    expect(formatted).toContain("GMT+3");
  });
});

describe("operation payout & schema", () => {
  it("computes clan share and per-member payout accurately", () => {
    const res = calculateOperationPayout({
      totalLootUsd: 500_000,
      clanSharePct: 20,
      attendedCount: 2,
    });
    expect(res.clanShareUsd).toBe(100_000);
    expect(res.perMemberShareUsd).toBe(200_000);

    const zeroMembers = calculateOperationPayout({
      totalLootUsd: 100_000,
      clanSharePct: 25,
      attendedCount: 0,
    });
    expect(zeroMembers.clanShareUsd).toBe(25_000);
    expect(zeroMembers.perMemberShareUsd).toBe(0);

    const overridden = calculateOperationPayout({
      totalLootUsd: 500_000,
      clanSharePct: 20,
      attendedCount: 4,
      clanDepositOverrideUsd: 140_000,
    });
    expect(overridden.clanShareUsd).toBe(140_000);
    expect(overridden.perMemberShareUsd).toBe(90_000);
  });

  it("validates OperationCompleteSchema payloads", () => {
    const ok = OperationCompleteSchema.safeParse({
      operationId: 7,
      action: "complete",
      outcome: "success",
      totalLootUsd: 600_000,
      clanSharePct: 20,
      clanDepositDirtyUsd: 120_000,
      payoutWallet: "dirty",
      attendance: { "1": "attended", "2": "noshow" },
      summaryNotes: "Чистый уход через порт",
    });
    expect(ok.success).toBe(true);

    const badPct = OperationCompleteSchema.safeParse({
      operationId: 7,
      action: "complete",
      clanSharePct: 150,
    });
    expect(badPct.success).toBe(false);
  });
});
