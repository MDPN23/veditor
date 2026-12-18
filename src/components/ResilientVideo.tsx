import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  OffthreadVideo,
  getRemotionEnvironment,
  type RemotionOffthreadVideoProps,
} from "remotion";

const MAX_PREVIEW_RETRIES = 5;

function appendCacheBuster(src: string, retryCount: number, nonce: number): string {
  if (retryCount <= 0) {
    return src;
  }
  const separator = src.includes("?") ? "&" : "?";
  return `${src}${separator}_retry=${retryCount}&_t=${nonce}`;
}

export const ResilientVideo: React.FC<RemotionOffthreadVideoProps> = ({
  src,
  onError,
  ...rest
}) => {
  const isRendering = getRemotionEnvironment().isRendering;
  const [retryState, setRetryState] = useState({ count: 0, nonce: 0 });
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setRetryState({ count: 0, nonce: 0 });
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [src]);

  const handlePreviewError = useCallback(
    (err: Error) => {
      onError?.(err);

      setRetryState((prev) => {
        if (prev.count >= MAX_PREVIEW_RETRIES) {
          console.error(
            `[ResilientVideo] Media playback failed after ${MAX_PREVIEW_RETRIES} retries:`,
            err
          );
          return prev;
        }

        const nextCount = prev.count + 1;
        console.warn(
          `[ResilientVideo] Transient preview playback/seek error (attempt ${nextCount}/${MAX_PREVIEW_RETRIES}), reloading video element:`,
          err.message
        );

        if (retryTimerRef.current) {
          clearTimeout(retryTimerRef.current);
        }

        // Schedule a fresh mount with a cache-busting query string so Chromium's
        // FFmpegDemuxer discards any corrupted byte-range buffer and re-seeks cleanly.
        retryTimerRef.current = setTimeout(() => {
          retryTimerRef.current = null;
          setRetryState({ count: nextCount, nonce: Date.now() });
        }, 120 * nextCount);

        return prev;
      });
    },
    [onError]
  );

  const effectiveSrc = useMemo(
    () =>
      isRendering
        ? src
        : appendCacheBuster(src, retryState.count, retryState.nonce),
    [isRendering, src, retryState.count, retryState.nonce]
  );

  if (isRendering) {
    return <OffthreadVideo src={src} onError={onError} {...rest} />;
  }

  return (
    <OffthreadVideo
      key={`${src}#${retryState.count}#${retryState.nonce}`}
      src={effectiveSrc}
      onError={handlePreviewError}
      {...rest}
    />
  );
};
