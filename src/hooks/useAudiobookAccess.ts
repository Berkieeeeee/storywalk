import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { getBlockedAudiobookIds, setAudiobookAllowed } from '@/db/audiobookStore';

export function useAudiobookAccess(childId: string | undefined) {
  const db = useSQLiteContext();
  const [blockedIds, setBlockedIds] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [loadedChildId, setLoadedChildId] = useState<string>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!childId) {
      setBlockedIds(new Set());
      setLoading(false);
      setLoadedChildId(undefined);
      setError(null);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    setError(null);
    void getBlockedAudiobookIds(db, childId)
      .then((ids) => {
        if (active) {
          setBlockedIds(ids);
          setLoadedChildId(childId);
        }
      })
      .catch((cause: unknown) => {
        console.warn('Luisterrechten ophalen mislukt:', cause);
        if (active) {
          setLoadedChildId(childId);
          setError('De luisterrechten konden niet worden geladen.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [childId, db]);

  const setAllowed = useCallback(
    async (audiobookId: string, allowed: boolean) => {
      if (!childId) return false;
      try {
        await setAudiobookAllowed(db, childId, audiobookId, allowed);
      } catch (cause) {
        console.warn('Luisterrecht opslaan mislukt:', cause);
        setError('De luisterrechten konden niet worden opgeslagen. Probeer het opnieuw.');
        return false;
      }

      setBlockedIds((current) => {
        const next = new Set(current);
        if (allowed) next.delete(audiobookId);
        else next.add(audiobookId);
        return next;
      });
      setError(null);
      return true;
    },
    [childId, db],
  );

  return { blockedIds, loading: !!childId && (loading || loadedChildId !== childId), error, setAllowed };
}
