export function supportsWebGL2(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    if (!context) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

let runtimeSupport: boolean | undefined;

// The asset preload and Canvas share one short-lived probe.
export function getRuntimeWebGLSupport() {
  return (runtimeSupport ??= supportsWebGL2());
}
