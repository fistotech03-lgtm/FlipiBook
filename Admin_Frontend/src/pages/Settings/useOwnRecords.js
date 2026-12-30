import { useCallback, useEffect, useState } from 'react';

/** Loads a list when the page opens and again on `reload`. The old list stays visible meanwhile. */
export default function useOwnRecords(load, key) {
  const [records, setRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      setRecords((await load())[key]);
    } catch {
      setRecords([]);
      setError('Unable to load this list. Please try Refresh.');
    } finally {
      setIsLoading(false);
    }
  }, [load, key]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { records, isLoading, error, reload };
}
