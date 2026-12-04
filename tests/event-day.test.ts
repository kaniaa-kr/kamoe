import { describe, expect, it } from "bun:test";
import { APP_NAME, APP_TAGLINE, DIVISIONS, mapEventDay } from "../lib/constants";

describe("konstanta dan pemetaan event_day", () => {
  it("menggunakan nama aplikasi dan tagline yang benar", () => {
    expect(APP_NAME).toBe("kamoe");
    expect(APP_TAGLINE).toBe("kamoe — Kas Moeni PARTISI 2026");
  });

  it("mendefinisikan tepat 8 bidang", () => {
    expect(DIVISIONS).toHaveLength(8);
    expect(DIVISIONS).toEqual([
      "Sekretaris",
      "Acara",
      "HPDD",
      "Perlengkapan",
      "Kesehatan",
      "Konsumsi",
      "Bendahara",
      "KKD",
    ]);
  });

  it("memetakan tanggal kegiatan 12–14 Desember 2026", () => {
    expect(mapEventDay("2026-12-11")).toBe("Pra-Acara");
    expect(mapEventDay("2026-12-12")).toBe("Hari 1");
    expect(mapEventDay("2026-12-13")).toBe("Hari 2");
    expect(mapEventDay("2026-12-14")).toBe("Hari 3");
    expect(mapEventDay("2026-12-15")).toBe("Pasca-Acara");
  });
});
