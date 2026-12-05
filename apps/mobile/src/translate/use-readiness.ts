/**
 * The facts the readiness notice reads before a conversation: the microphone
 * permission and inputs, whether the translation service answers, and the credit
 * balance. Each is asked again when the app comes back to the foreground — what a
 * person who just fixed the problem does next — and never polled.
 */

import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { AudioManager } from 'react-native-audio-api';
import { z } from 'zod';
import { getCreditBalance } from '@/clients/api-client';
import { creditQueryKeys } from '@/billing/use-credit-balance';
import { API_BASE_URL } from '@/config/api-base-url';
import { useLocale } from '@/i18n/locale-provider';
import { creditsFault, microphoneFault, type CreditsFault, type MicPermission } from './readiness';
import type { MessageKey } from '@chatofy/i18n';

/** The raw probe body, mirrored from the API's health DTO. */
const healthSchema = z.object({ status: z.literal('ok'), time: z.string() });
const HEALTH_TIMEOUT_MS = 5000;

async function checkHealth(signal: AbortSignal): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/health`, { signal });
  if (!response.ok) throw new Error(`health responded ${response.status}`);
  healthSchema.parse(await response.json());
}

/**
 * How many inputs the phone lists. Android only: iOS lists the inputs of the active
 * audio route, which is empty until a recording session is configured, and reading
 * that as "no microphone" would warn every reader who has one.
 */
async function inputCount(): Promise<number | null> {
  if (Platform.OS !== 'android') return null;
  const info = await AudioManager.getDevicesInfo();
  return info.availableInputs.length;
}

export interface Readiness {
  micKey: MessageKey | null;
  serviceDown: boolean;
  credits: CreditsFault | null;
}

export function useReadiness(): Readiness {
  const { locale } = useLocale();
  const [permission, setPermission] = useState<MicPermission>('unknown');
  const [inputs, setInputs] = useState<number | null>(null);
  const [serviceDown, setServiceDown] = useState(false);
  // Which probe is the current answer: a hung one settling late must not overwrite a
  // newer one that already said the service is up.
  const seqRef = useRef(0);
  const balance = useQuery({ queryKey: creditQueryKeys.balance, queryFn: getCreditBalance });

  useEffect(() => {
    let cancelled = false;
    let inFlight: AbortController | null = null;

    const probe = () => {
      const id = (seqRef.current += 1);
      inFlight?.abort();
      const controller = new AbortController();
      inFlight = controller;
      const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
      // A hung API settles at the timeout, as a failure: silence would read as healthy.
      checkHealth(controller.signal)
        .then(
          () => {
            if (!cancelled && id === seqRef.current) setServiceDown(false);
          },
          () => {
            if (!cancelled && id === seqRef.current) setServiceDown(true);
          },
        )
        .finally(() => clearTimeout(timer));
    };

    const readMicrophone = () => {
      AudioManager.checkRecordingPermissions()
        .then((answer) => {
          if (!cancelled) setPermission(answer);
        })
        .catch(() => {
          if (!cancelled) setPermission('unknown');
        });
      inputCount()
        .then((count) => {
          if (!cancelled) setInputs(count);
        })
        .catch(() => {
          if (!cancelled) setInputs(null);
        });
    };

    probe();
    readMicrophone();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      probe();
      readMicrophone();
      void balance.refetch();
    });
    return () => {
      cancelled = true;
      inFlight?.abort();
      subscription.remove();
    };
    // `balance.refetch` is stable for the query's life; the listener is set up once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    micKey: microphoneFault(permission, inputs),
    serviceDown,
    credits: creditsFault(balance.data, locale),
  };
}
