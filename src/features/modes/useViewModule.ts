import { useEffect, useState } from 'react';

type Result<T> =
  { status: 'ready'; value: T } | { status: 'failed'; error: unknown };

/**
 * Start an independent view as soon as its code arrives. Waiting for a
 * Suspense reveal here would also delay the view's own imports and data
 * effects. Pass one stable module loader per hook. Cache code only.
 */
export function useViewModule<T>(load: () => Promise<T>, enabled = true) {
  const [result, setResult] = useState<Result<T>>();
  useEffect(() => {
    if (!enabled || result) return;
    let active = true;
    void load().then(
      (value) => {
        if (active) setResult({ status: 'ready', value });
      },
      (error: unknown) => {
        if (active) setResult({ status: 'failed', error });
      },
    );
    return () => {
      active = false;
    };
  }, [load, enabled, result]);
  return result;
}
