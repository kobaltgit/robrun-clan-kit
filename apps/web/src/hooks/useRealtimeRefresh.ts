"use client";

import { useEffect, useRef, useState } from "react";

export type ClientRealtimeTopic =
  | "operations"
  | "raid"
  | "applications"
  | "treasury"
  | "shipments"
  | "roster"
  | "maps"
  | "season";

type SubscriberEntry = {
  topics: Set<string>;
  onEvent: () => void;
};

let sharedSource: EventSource | null = null;
let sharedConnected = false;
const subscribers = new Set<SubscriberEntry>();
const connectionListeners = new Set<(connected: boolean) => void>();

function notifyConnection(next: boolean) {
  sharedConnected = next;
  for (const cb of connectionListeners) {
    cb(next);
  }
}

function attachSharedSource() {
  if (sharedSource || typeof window === "undefined") return;
  const source = new EventSource("/api/events/stream");
  sharedSource = source;

  source.onopen = () => notifyConnection(true);
  source.onerror = () => notifyConnection(false);

  source.addEventListener("update", (ev) => {
    try {
      const data = JSON.parse((ev as MessageEvent<string>).data) as { topic?: string };
      for (const sub of subscribers) {
        if (!data.topic || sub.topics.has(data.topic)) {
          sub.onEvent();
        }
      }
    } catch {
      for (const sub of subscribers) {
        sub.onEvent();
      }
    }
  });
}

function detachSharedSourceIfUnused() {
  if (subscribers.size === 0 && sharedSource) {
    sharedSource.close();
    sharedSource = null;
    notifyConnection(false);
  }
}

export function useRealtimeRefresh(
  topics: ClientRealtimeTopic[],
  onRefresh: () => void
) {
  const [connected, setConnected] = useState<boolean>(
    () => sharedSource?.readyState === EventSource.OPEN || sharedConnected
  );
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const topicsKey = topics.join(",");

  useEffect(() => {
    const topicSet = new Set(topicsKey.split(",").filter(Boolean));
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        onRefreshRef.current();
      }, 150);
    };

    const entry: SubscriberEntry = {
      topics: topicSet,
      onEvent: triggerRefresh,
    };

    subscribers.add(entry);
    connectionListeners.add(setConnected);
    attachSharedSource();
    setConnected(sharedSource?.readyState === EventSource.OPEN || sharedConnected);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        triggerRefresh();
      }
    };
    const handleFocus = () => triggerRefresh();

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocus);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      subscribers.delete(entry);
      connectionListeners.delete(setConnected);
      detachSharedSourceIfUnused();
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocus);
    };
  }, [topicsKey]);

  return { connected };
}
