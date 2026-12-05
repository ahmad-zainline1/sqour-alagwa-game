import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoinGift } from '../net/apiTypes';
import { isApiConfigured } from '../net/api';
import {
  acknowledgeGift,
  fetchWaitingGifts,
  getStoredPilot,
  isGiftReceived,
  markGiftReceived,
  StoredPilot,
} from './pilot';

const REFRESH_EVERY_MS = 60_000;

/**
 * This device's Registered Pilot and the Coin Gifts waiting for it.
 * Gifts are fetched on load, after registering/restoring, and when the tab is shown again
 * (at most once a minute). `collect` credits one gift exactly once on this device.
 */
export function usePilotGifts(onCredit: (amount: number) => void) {
  const [pilot, setPilot] = useState<StoredPilot | null>(() => getStoredPilot());
  const [gifts, setGifts] = useState<CoinGift[]>([]);
  const lastFetchRef = useRef(0);
  const fetchingRef = useRef(false);
  const onCreditRef = useRef(onCredit);
  onCreditRef.current = onCredit;

  const refresh = useCallback(async (force = false) => {
    if (!isApiConfigured() || !getStoredPilot() || fetchingRef.current) return;
    const now = Date.now();
    if (!force && now - lastFetchRef.current < REFRESH_EVERY_MS) return;
    lastFetchRef.current = now;
    fetchingRef.current = true;
    try {
      const waiting = await fetchWaitingGifts();
      if (waiting.length === 0) return;
      setGifts((prev) => {
        const seen = new Set(prev.map((g) => g.id));
        return [...prev, ...waiting.filter((g) => !seen.has(g.id))];
      });
    } finally {
      fetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh(true);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const onRegistered = useCallback(
    (p: StoredPilot) => {
      setPilot(p);
      void refresh(true); // the Registration Reward is waiting right away
    },
    [refresh]
  );

  /** Credits the first waiting gift: remember it locally first, then add Coins, then acknowledge. */
  const giftsRef = useRef(gifts);
  giftsRef.current = gifts;
  const collect = useCallback(() => {
    const gift = giftsRef.current[0];
    if (!gift) return;
    if (!isGiftReceived(gift.id)) {
      markGiftReceived(gift.id);
      onCreditRef.current(gift.amount);
    }
    acknowledgeGift(gift.id);
    giftsRef.current = giftsRef.current.slice(1); // guards a fast double tap before re-render
    setGifts((prev) => prev.filter((g) => g.id !== gift.id));
  }, []);

  return { pilot, gifts, onRegistered, collect };
}
