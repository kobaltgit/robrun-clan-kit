export interface RaidTargetsInput {
  regularDoors: number;
  reinforcedDoors: number;
  safes: number;
  securityPanels: number;
}

export interface RaidEstimateResult {
  greenDecoders: number;
  purpleDecoders: number;
  goldDecoders: number;
  estimatedCashUsd: number;
  barterHints: {
    usbDrives: number;
    codeTablets: number;
    actionCameras: number;
  };
}

/**
 * Estimates green/purple/gold decoders & Suspicious Door barter costs for a base raid.
 */
export function estimateRaidDecoders(input: RaidTargetsInput): RaidEstimateResult {
  const regularDoors = Math.max(0, Math.floor(input.regularDoors));
  const reinforcedDoors = Math.max(0, Math.floor(input.reinforcedDoors));
  const safes = Math.max(0, Math.floor(input.safes));
  const securityPanels = Math.max(0, Math.floor(input.securityPanels));

  const greenDecoders = regularDoors + securityPanels;
  const purpleDecoders = reinforcedDoors * 2 + safes;
  const goldDecoders = safes + Math.floor(reinforcedDoors / 2);

  // Typical Suspicious Door barter equivalents + cash overhead
  const usbDrives = greenDecoders * 2 + purpleDecoders;
  const codeTablets = purpleDecoders + goldDecoders * 2;
  const actionCameras = goldDecoders;

  const estimatedCashUsd =
    greenDecoders * 4_500 + purpleDecoders * 12_000 + goldDecoders * 30_000;

  return {
    greenDecoders,
    purpleDecoders,
    goldDecoders,
    estimatedCashUsd,
    barterHints: {
      usbDrives,
      codeTablets,
      actionCameras,
    },
  };
}
