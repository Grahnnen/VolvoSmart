import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MockVehicleApi, type VehicleApi } from '../services';
import type { SimulationSettings } from '../services/mock/simulationSettings';
import type { CommandRecord, CommandType, Device, VehicleSnapshot } from '../types';
import { isCommandActive, LOCAL_COMMAND_PREFIX } from '../types';
import { usePreference } from './preferences';
import { DEFAULT_PAINT } from '../components/car/paints';

type LoadStatus = 'loading' | 'ready' | 'error';

export interface VehicleContextValue {
  status: LoadStatus;
  snapshot: VehicleSnapshot | null;
  devices: Device[];
  /** Error from the last API call, if any. Data may still be shown (last known). */
  error: string | null;
  /** Browser has network access. */
  browserOnline: boolean;
  /** Most recent heater command (active or finished, until dismissed). */
  heaterCommand: CommandRecord | null;
  vehicleName: string;
  setVehicleName(name: string): void;
  /** Paint preset id for the 3D car (app-local preference). */
  paintId: string;
  setPaintId(id: string): void;
  sendHeaterCommand(type: CommandType): Promise<void>;
  dismissCommand(): void;
  refresh(): Promise<void>;
  apiLabel: string;
  simulation: { settings: SimulationSettings; update(patch: Partial<SimulationSettings>): void } | null;
}

const VehicleContext = createContext<VehicleContextValue | null>(null);

const REFRESH_INTERVAL_MS = 30_000;

export function VehicleProvider({ api, children }: { api: VehicleApi; children: ReactNode }) {
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [snapshot, setSnapshot] = useState<VehicleSnapshot | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [heaterCommand, setHeaterCommand] = useState<CommandRecord | null>(null);
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [vehicleName, setVehicleName] = usePreference('vehicleName', '');
  const [paintId, setPaintId] = usePreference('paint', DEFAULT_PAINT);
  const mock = api instanceof MockVehicleApi ? api : null;
  const [simSettings, setSimSettings] = useState(() => mock?.getSimulation() ?? null);
  const commandRef = useRef<CommandRecord | null>(null);
  commandRef.current = heaterCommand;

  const refresh = useCallback(async () => {
    try {
      const [s, d] = await Promise.all([api.getSnapshot(), api.getDevices()]);
      setSnapshot(s);
      setDevices(d);
      setError(null);
      setStatus('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
      setStatus((prev) => (prev === 'ready' ? 'ready' : 'error'));
    }
  }, [api]);

  // Initial load, live events and a periodic consistency refresh.
  useEffect(() => {
    void refresh();
    const unsubscribe = api.subscribe((event) => {
      if (event.type === 'snapshot') {
        setSnapshot(event.snapshot);
        setError(null);
      } else if (event.type === 'devices') {
        setDevices(event.devices);
      } else if (event.type === 'command' && event.command.id === commandRef.current?.id) {
        setHeaterCommand(event.command);
      }
    });
    const timer = setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    const onVisible = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubscribe();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [api, refresh]);

  useEffect(() => {
    const on = () => {
      setBrowserOnline(true);
      void refresh();
    };
    const off = () => setBrowserOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [refresh]);

  const sendHeaterCommand = useCallback(
    async (type: CommandType) => {
      if (isCommandActive(commandRef.current)) return;
      const t = new Date().toISOString();
      const local: CommandRecord = { id: `${LOCAL_COMMAND_PREFIX}${Date.now()}`, type, status: 'pending', createdAt: t, updatedAt: t };
      setHeaterCommand(local);
      commandRef.current = local;
      try {
        const params = type === 'heater.start' && snapshot ? { runTimeMinutes: snapshot.heater.runTimeMinutes } : undefined;
        const sent = await api.sendCommand({ type, params });
        commandRef.current = sent;
        setHeaterCommand(sent);
      } catch (e) {
        setHeaterCommand({
          ...local,
          status: 'failed',
          updatedAt: new Date().toISOString(),
          message: e instanceof Error ? e.message : 'Command could not be sent',
        });
      }
    },
    [api, snapshot],
  );

  const dismissCommand = useCallback(() => setHeaterCommand((c) => (isCommandActive(c) ? c : null)), []);

  const value = useMemo<VehicleContextValue>(
    () => ({
      status,
      snapshot,
      devices,
      error,
      browserOnline,
      heaterCommand,
      vehicleName: vehicleName.trim() || snapshot?.vehicle.name || 'Volvo 945',
      setVehicleName,
      paintId,
      setPaintId,
      sendHeaterCommand,
      dismissCommand,
      refresh,
      apiLabel: api.label,
      simulation:
        mock && simSettings
          ? {
              settings: simSettings,
              update: (patch) => {
                mock.setSimulation(patch);
                setSimSettings(mock.getSimulation());
                void refresh();
              },
            }
          : null,
    }),
    [status, snapshot, devices, error, browserOnline, heaterCommand, vehicleName, setVehicleName, paintId, setPaintId, sendHeaterCommand, dismissCommand, refresh, api, mock, simSettings],
  );

  return <VehicleContext.Provider value={value}>{children}</VehicleContext.Provider>;
}

export function useVehicle() {
  const ctx = useContext(VehicleContext);
  if (!ctx) throw new Error('useVehicle must be used inside <VehicleProvider>');
  return ctx;
}
