/// <reference types="vite/client" />

declare module 'virtual:reshaped-delivery' {
  type Descriptor =
    import('./features/reshaped/delivery.mjs').DeliveryDescriptor;
  const assets: Record<string, Descriptor & { url: string }>;
  export default assets;
}
