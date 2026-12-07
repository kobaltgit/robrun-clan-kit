import { describe, expect, it } from "vitest";
import {
  resolveHeistIllustration,
  resolveOperationIllustration,
  resolveSettlementBuildingIcon,
  resolveStashItemIcon,
  resolveToolIcon,
  resolveWeaponIcon,
} from "../src/index.js";

describe("icon resolvers", () => {
  it("resolves exact stash item keys and free-text RU/EN stash requests", () => {
    expect(resolveStashItemIcon("decoder_green")).toBe("/icons/items/decoder_green.webp");
    expect(resolveStashItemIcon("fuse_red")).toBe("/icons/items/fuse_red.webp");
    expect(resolveStashItemIcon("war_kit")).toBe("/icons/items/war_kit.webp");
    expect(resolveStashItemIcon("vip_key_5")).toBe("/icons/items/vip_key_5.webp");
    expect(resolveStashItemIcon("idcard_key_1")).toBe("/icons/items/idcard_key_1.webp");

    expect(resolveStashItemIcon("Красный фьюз (+20)")).toBe("/icons/items/fuse_red.webp");
    expect(resolveStashItemIcon("Золотой декодер")).toBe("/icons/items/decoder_gold.webp");
    expect(resolveStashItemIcon("Purple Decoder")).toBe("/icons/items/decoder_purple.webp");
    expect(resolveStashItemIcon("Мини-бур")).toBe("/icons/items/mini_drill_1.webp");
    expect(resolveStashItemIcon("mini-drill")).toBe("/icons/items/mini_drill_1.webp");
    expect(resolveStashItemIcon("glass-cutter")).toBe("/icons/items/glass_cutter_1.webp");
    expect(resolveStashItemIcon("Джеммер")).toBe("/icons/items/auto_flipper_1.webp");
    expect(resolveStashItemIcon("Бур для банка")).toBe("/icons/items/drill.webp");
    expect(resolveStashItemIcon("Ключ-карта")).toBe("/icons/items/vip_key_1.webp");
    expect(resolveStashItemIcon("Keycard")).toBe("/icons/items/vip_key_1.webp");
    expect(resolveStashItemIcon("ID-карта")).toBe("/icons/items/id_card.webp");
    expect(resolveStashItemIcon("ID Card")).toBe("/icons/items/id_card.webp");
    expect(resolveStashItemIcon("Случайный предмет без иконки")).toBeNull();
  });

  it("resolves settlement special hex titles and icons cleanly", () => {
    expect(resolveSettlementBuildingIcon("Arms Factory")).toBe(
      "/icons/buildings/ArmsFactory_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Фабрика снаряжения")).toBe(
      "/icons/buildings/EquipmentFactory_1_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Бункер")).toBe(
      "/icons/buildings/Bunker_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Лаборатория")).toBe(
      "/icons/buildings/Laboratory_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Водохранилище")).toBe(
      "/icons/buildings/WaterTower_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Чёрный рынок")).toBe(
      "/icons/buildings/BlackMarket_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Штаб района Highlands")).toBe(
      "/icons/buildings/MilitaryBase_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Заброшенный блокпост")).toBe(
      "/icons/buildings/Distributor_1_IconRealm.webp"
    );
    expect(resolveSettlementBuildingIcon("Обычное поселение")).toBeNull();
  });

  it("resolves heist and operation illustrations", () => {
    expect(resolveHeistIllustration("looty-bay-bank")).toBe("/icons/ui/Bank.webp");
    expect(resolveHeistIllustration("grand-hotel")).toBe("/icons/ui/Hotel.webp");
    expect(resolveHeistIllustration("art-gallery")).toBe("/icons/ui/Museum.webp");
    expect(resolveHeistIllustration("gas-station")).toBe("/icons/ui/Robbery.webp");

    expect(resolveOperationIllustration("heist", "looty-bay-bank")).toBe("/icons/ui/Bank.webp");
    expect(resolveOperationIllustration("heist")).toBe("/icons/ui/Robbery.webp");
    expect(resolveOperationIllustration("bizwar", "biz-1")).toBe("/icons/ui/BgScreenVendor.webp");
    expect(resolveOperationIllustration("convoy")).toBe("/icons/ui/CarTheft.webp");
  });

  it("resolves weapon and tool icon paths", () => {
    expect(resolveWeaponIcon("m249_m2")).toBe("/icons/weapons/m249_m2.webp");
    expect(resolveWeaponIcon("weapon_drm14_mk2")).toBe("/icons/weapons/weapon_drm14_mk2.webp");
    expect(resolveToolIcon("glass_cutter_1")).toBe("/icons/items/glass_cutter_1.webp");
  });
});
