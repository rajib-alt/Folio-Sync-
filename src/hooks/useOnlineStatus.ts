import { useEffect, useState } from 'react';

interface NetworkConnection {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
  addEventListener?: (name: string, fn: () => void) => void;
  removeEventListener?: (name: string, fn: () => void) => void;
}

export interface ConnectionState {
  isOnline: boolean;
  connectionType?: string;
  saveData: boolean;
}

function readConnectionState(): ConnectionState {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const conn = (
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { connection?: NetworkConnection }).connection
      : undefined
  );
  return {
    isOnline,
    connectionType: conn?.type,
    saveData: Boolean(conn?.saveData),
  };
}

export function useOnlineStatus(): ConnectionState {
  const [state, setState] = useState<ConnectionState>(readConnectionState);

  useEffect(() => {
    const update = () => setState(readConnectionState());
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    const conn = (navigator as unknown as { connection?: NetworkConnection }).connection;
    conn?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      conn?.removeEventListener?.('change', update);
    };
  }, []);

  return state;
}
