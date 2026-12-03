import { useCallback, useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { basketStorageKey, emptyBasket, parseBasket, serializeBasket, type Basket } from '@/lib/basket';
import { useSession } from '@/lib/session';

/**
 * The basket every sales screen shares. One in-memory copy (so New sale, Checkout and the Sales hub agree), loaded
 * from and saved to AsyncStorage under the signed-in employee's own key -- close the app and the basket is still
 * there; another manager on the same phone never sees it. The pure rules are in lib/basket.ts.
 */
let current: Basket = emptyBasket();
let owner: string | null = null;
let ready = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

async function load(employeeId: string) {
  owner = employeeId;
  ready = false;
  current = emptyBasket();
  emit();
  const raw = await AsyncStorage.getItem(basketStorageKey(employeeId)).catch(() => null);
  if (owner !== employeeId) return; // someone else signed in while this was loading
  current = parseBasket(raw);
  ready = true;
  emit();
}

function set(next: Basket) {
  current = next;
  emit();
  if (owner) AsyncStorage.setItem(basketStorageKey(owner), serializeBasket(next)).catch(() => undefined);
}

export function useBasket() {
  const { employee } = useSession();
  const employeeId = employee?.id ?? null;

  useEffect(() => {
    if (employeeId && owner !== employeeId) void load(employeeId);
    if (!employeeId && owner) {
      owner = null;
      ready = false;
      current = emptyBasket();
      emit();
    }
  }, [employeeId]);

  const basket = useSyncExternalStore(subscribe, () => current);
  const isReady = useSyncExternalStore(subscribe, () => ready);
  const update = useCallback((fn: (b: Basket) => Basket) => set(fn(current)), []);
  const discard = useCallback(() => {
    current = emptyBasket();
    emit();
    if (owner) AsyncStorage.removeItem(basketStorageKey(owner)).catch(() => undefined);
  }, []);

  return { basket, update, discard, ready: isReady };
}
