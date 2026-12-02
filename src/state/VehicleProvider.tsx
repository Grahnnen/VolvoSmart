import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MockVehicleApi, type VehicleApi } from '../services';
import type { SimulationSettings } from '../services/mock/simulationSettings';
import type { CommandDomain, CommandRecord, CommandRequest, CommandType, Device, VehicleSnapshot } from '../types';
import { commandDomain, isCommandActive, LOCAL_COMMAND_PREFIX } from '../types';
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
  /** Most recent command per domain (heater, later locks, engine…), active or finished until dismissed. */
  commands: Partial<Record<CommandDomain, CommandRecord>>;
  vehicleName: string;
  setVehicleName(name: string): void;
  /** Paint preset id for the 3D car (app-local preference). */
  paintId: string;
  setPaintId(id: string): void;
  /** Sends a command unless one is already running in the same domain. */
  sendCommand(type: CommandType, params?: CommandRequest['params']): Promise<void>;
  dismissCommand(domain: CommandDomain): void;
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
  const [commands, setCommands] = useState<Partial<Record<CommandDomain, CommandRecord>>>({});
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [vehicleName, setVehicleName] = usePreference('vehicleName', '');
  const [paintId, setPaintId] = usePreference('paint', DEFAULT_PAINT);
  const mock = api instanceof MockVehicleApi ? api : null;
  const [simSettings, setSimSettings] = useState(() => mock?.getSimulation() ?? null);
  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  const putCommand = useCallback((c: CommandRecord) => {
    const domain = commandDomain(c.type);
    commandsRef.current = { ...commandsRef.current, [domain]: c };
    setCommands(commandsRef.current);
  }, []);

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
      } else if (event.type === 'command' && commandsRef.current[commandDomain(event.command.type)]?.id === event.command.id) {
        putCommand(event.command);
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
  }, [api, refresh, putCommand]);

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

  const sendCommand = useCallback(
    async (type: CommandType, params?: CommandRequest['params']) => {
      if (isCommandActive(commandsRef.current[commandDomain(type)])) return;
      const t = new Date().toISOString();
      const local: CommandRecord = { id: `${LOCAL_COMMAND_PREFIX}${Date.now()}`, type, status: 'pending', createdAt: t, updatedAt: t };
      putCommand(local);
      try {
        putCommand(await api.sendCommand({ type, params }));
      } catch (e) {
        putCommand({
          ...local,
          status: 'failed',
          updatedAt: new Date().toISOString(),
          message: e instanceof Error ? e.message : 'Command could not be sent',
        });
      }
    },
    [api, putCommand],
  );

  const dismissCommand = useCallback((domain: CommandDomain) => {
    if (isCommandActive(commandsRef.current[domain])) return;
    const next = { ...commandsRef.current };
    delete next[domain];
    commandsRef.current = next;
    setCommands(next);
  }, []);

  const value = useMemo<VehicleContextValue>(
    () => ({
      status,
      snapshot,
      devices,
      error,
      browserOnline,
      commands,
      vehicleName: vehicleName.trim() || snapshot?.vehicle.name || 'Volvo 945',
      setVehicleName,
      paintId,
      setPaintId,
      sendCommand,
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
    [status, snapshot, devices, error, browserOnline, commands, vehicleName, setVehicleName, paintId, setPaintId, sendCommand, dismissCommand, refresh, api, mock, simSettings],
  );

  return <VehicleContext.Provider value={value}>{children}</VehicleContext.Provider>;
}

export function useVehicle() {
  const ctx = useContext(VehicleContext);
  if (!ctx) throw new Error('useVehicle must be used inside <VehicleProvider>');
  return ctx;
}
