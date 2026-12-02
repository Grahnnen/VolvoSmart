import type { CommandRecord, CommandRequest, Device, VehicleSnapshot } from '../../types';
import { ApiError, type VehicleApi, type VehicleEvent } from '../api';
import { loadSimulation, saveSimulation, type SimulationSettings } from './simulationSettings';

/**
 * In-browser simulator of the future backend + vehicle.
 *
 * It behaves like the real chain would: API -> MQTT -> gateway -> heater,
 * with latency at each hop, and heater state that only changes when the
 * simulated vehicle reports it.
 */

const TELEMETRY_INTERVAL_MS = 5_000;
const API_LATENCY_MS = 350;
const ACK_DELAY_MS = 1_600;
const HEATER_FEEDBACK_DELAY_MS = 4_500;
const COMMAND_TIMEOUT_MS = 15_000;

const nowIso = () => new Date().toISOString();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const jitter = (amp: number) => (Math.random() - 0.5) * 2 * amp;
const newId = () =>
  typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `cmd-${Date.now()}-${Math.random().toString(16).slice(2)}`;

export class MockVehicleApi implements VehicleApi {
  readonly label = 'Mock simulator';

  private sim: SimulationSettings = loadSimulation();
  private listeners = new Set<(e: VehicleEvent) => void>();
  private commands = new Map<string, CommandRecord>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopHeaterAt: number | null = null;
  private state: VehicleSnapshot;
  private devices: Device[];

  constructor() {
    const t = nowIso();
    this.state = {
      vehicle: { id: 'v945-001', name: 'Volvo 945', model: '945 Estate', modelYear: 1997, registration: 'KEL 531' },
      connectivity: { status: 'online', lastSeen: t, network: 'LTE', signalDbm: -79 },
      heater: { state: 'off', runningSince: null, runTimeMinutes: 30 },
      ignition: 'off',
      interiorTemperature: { value: 3.4, unit: '°C', updatedAt: t },
      exteriorTemperature: null,
      batteryVoltage: { value: 12.58, unit: 'V', updatedAt: t },
      position: null,
    };
    this.devices = [
      {
        id: 'gw-1',
        kind: 'gateway',
        name: 'Main gateway',
        status: 'online',
        hardware: 'LilyGO T-A7670E (ESP32 + LTE Cat-1)',
        firmware: '0.1.0-dev',
        installation: 'Behind glovebox on a fused accessory tap. Plug-in harness, fully removable.',
        lastSeen: t,
        details: { Modem: 'SIMCom A7670E', Network: 'LTE' },
      },
      {
        id: 'temp-int',
        kind: 'temperature-sensor',
        name: 'Interior temperature',
        status: 'online',
        hardware: 'DS18B20 1-Wire',
        installation: 'Clipped under the centre console. No drilling.',
        lastSeen: t,
      },
      {
        id: 'batt-1',
        kind: 'battery-monitor',
        name: 'Battery monitor',
        status: 'online',
        hardware: 'Voltage divider on gateway ADC',
        installation: 'Measured through the gateway power harness.',
        lastSeen: t,
      },
      {
        id: 'relay-1',
        kind: 'relay-controller',
        name: 'Heater relay controller',
        status: 'online',
        hardware: 'Opto-isolated relay, parallel to original timer',
        installation: 'Piggy-back connector on the heater timer harness. Original timer keeps working.',
        lastSeen: t,
      },
      {
        id: 'ign-1',
        kind: 'ignition-sense',
        name: 'Ignition sense',
        status: 'online',
        hardware: 'Opto-isolated input',
        installation: 'Read-only tap on an ignition-switched circuit.',
        lastSeen: t,
      },
      {
        id: 'gps-1',
        kind: 'gps',
        name: 'GPS receiver',
        status: 'not-installed',
        hardware: 'Planned: A7670E GNSS or external module',
        lastSeen: null,
      },
    ];

    if (this.sim.vehicleOffline) {
      // Pretend the car went out of coverage a while ago.
      const lastSeen = new Date(Date.now() - 47 * 60_000).toISOString();
      this.state.connectivity = { ...this.state.connectivity, status: 'offline', lastSeen };
      this.devices = this.devices.map((d) => (d.status === 'not-installed' ? d : { ...d, status: 'offline', lastSeen }));
    }
  }

  // ---- Simulation controls (mock only) -------------------------------------

  getSimulation(): SimulationSettings {
    return { ...this.sim };
  }

  setSimulation(patch: Partial<SimulationSettings>) {
    this.sim = { ...this.sim, ...patch };
    saveSimulation(this.sim);
    if (!this.sim.heaterFailsToStart && this.state.heater.state === 'fault') {
      this.state.heater = { ...this.state.heater, state: 'off', faultMessage: undefined };
    }
    this.tick();
  }

  // ---- VehicleApi ------------------------------------------------------------

  async getSnapshot(): Promise<VehicleSnapshot> {
    await this.request();
    return structuredClone(this.state);
  }

  async getDevices(): Promise<Device[]> {
    await this.request();
    return structuredClone(this.devices);
  }

  async getCommand(id: string): Promise<CommandRecord> {
    await this.request();
    const c = this.commands.get(id);
    if (!c) throw new ApiError('Command not found', 404);
    return { ...c };
  }

  async sendCommand(request: CommandRequest): Promise<CommandRecord> {
    await this.request();
    const t = nowIso();
    const cmd: CommandRecord = {
      id: newId(),
      type: request.type,
      status: 'sent',
      createdAt: t,
      updatedAt: t,
      message: 'Sent to vehicle',
    };
    this.commands.set(cmd.id, cmd);
    void this.deliver(cmd.id, request);
    return { ...cmd };
  }

  subscribe(listener: (e: VehicleEvent) => void) {
    this.listeners.add(listener);
    if (!this.timer) this.timer = setInterval(() => this.tick(), TELEMETRY_INTERVAL_MS);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  // ---- Internals ---------------------------------------------------------------

  private async request() {
    await sleep(API_LATENCY_MS + jitter(150));
    if (this.sim.apiUnavailable) throw new ApiError('VolvoSmart service is unreachable', 503);
  }

  private emit(e: VehicleEvent) {
    this.listeners.forEach((l) => l(e));
  }

  private updateCommand(id: string, patch: Partial<CommandRecord>) {
    const c = this.commands.get(id);
    if (!c || c.status === 'completed' || c.status === 'failed' || c.status === 'timeout') return;
    const next = { ...c, ...patch, updatedAt: nowIso() };
    this.commands.set(id, next);
    this.emit({ type: 'command', command: { ...next } });
  }

  /** Simulates MQTT delivery, gateway acknowledgement and heater feedback. */
  private async deliver(id: string, request: CommandRequest) {
    const timeout = setTimeout(
      () =>
        this.updateCommand(id, {
          status: 'timeout',
          message: this.sim.vehicleOffline
            ? 'The vehicle did not respond. It may be out of coverage.'
            : 'No confirmation from the heater.',
        }),
      COMMAND_TIMEOUT_MS,
    );

    await sleep(ACK_DELAY_MS);
    if (this.sim.vehicleOffline) return; // never acknowledged -> timeout fires
    this.updateCommand(id, { status: 'acknowledged', acknowledgedAt: nowIso(), message: 'Received by vehicle gateway' });

    await sleep(HEATER_FEEDBACK_DELAY_MS);
    if (this.sim.vehicleOffline) return;

    if (request.type === 'heater.start') {
      if (this.sim.heaterFailsToStart) {
        clearTimeout(timeout);
        this.state.heater = {
          ...this.state.heater,
          state: 'fault',
          runningSince: null,
          faultMessage: 'Heater did not report running within the start window.',
        };
        this.updateCommand(id, { status: 'failed', message: 'Heater did not confirm start' });
        this.tick();
        return;
      }
      const minutes = Number(request.params?.runTimeMinutes ?? this.state.heater.runTimeMinutes);
      this.state.heater = { state: 'running', runningSince: nowIso(), runTimeMinutes: minutes };
      this.stopHeaterAt = Date.now() + minutes * 60_000;
    } else {
      this.state.heater = { ...this.state.heater, state: 'off', runningSince: null, faultMessage: undefined };
      this.stopHeaterAt = null;
    }
    clearTimeout(timeout);
    this.updateCommand(id, { status: 'completed', message: 'Confirmed by heater feedback' });
    this.tick();
  }

  /** One telemetry cycle from the simulated vehicle. */
  private tick() {
    const s = this.state;
    const t = nowIso();

    if (this.sim.vehicleOffline) {
      s.connectivity = { ...s.connectivity, status: 'offline' };
      this.devices = this.devices.map((d) => (d.status === 'not-installed' ? d : { ...d, status: 'offline' }));
    } else {
      if (this.stopHeaterAt && Date.now() >= this.stopHeaterAt) {
        s.heater = { ...s.heater, state: 'off', runningSince: null };
        this.stopHeaterAt = null;
      }
      const heating = s.heater.state === 'running';
      const temp = s.interiorTemperature.value ?? 3;
      const target = heating ? 21 : 2.5;
      s.interiorTemperature = {
        ...s.interiorTemperature,
        value: round(temp + (target - temp) * 0.06 + jitter(0.05)),
        updatedAt: t,
      };
      const baseV = heating ? 12.22 : 12.58;
      const v = s.batteryVoltage.value ?? baseV;
      s.batteryVoltage = { ...s.batteryVoltage, value: round(v + (baseV - v) * 0.3 + jitter(0.01), 2), updatedAt: t };
      s.connectivity = { ...s.connectivity, status: 'online', lastSeen: t, signalDbm: Math.round(-79 + jitter(4)) };
      this.devices = this.devices.map((d) => (d.status === 'not-installed' ? d : { ...d, status: 'online', lastSeen: t }));
    }

    if (this.sim.apiUnavailable) return; // backend down: no events reach the app
    s.body = this.sim.bodyModule
      ? {
          locks: this.sim.unlocked || this.sim.driverDoorOpen || this.sim.tailgateOpen ? 'unlocked' : 'locked',
          openings: {
            frontLeft: this.sim.driverDoorOpen,
            frontRight: false,
            rearLeft: false,
            rearRight: false,
            tailgate: this.sim.tailgateOpen,
          },
          updatedAt: t,
        }
      : null;
    this.emit({ type: 'snapshot', snapshot: structuredClone(s) });
    this.emit({ type: 'devices', devices: structuredClone(this.devices) });
  }
}
