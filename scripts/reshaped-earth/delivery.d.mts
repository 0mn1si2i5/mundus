import type { DeliveryDescriptor } from '../../src/features/reshaped/delivery.mjs';
export function buildDelivery(root: string): Promise<
  Map<
    string,
    {
      bytes: Uint8Array;
      descriptor: DeliveryDescriptor;
    }
  >
>;
