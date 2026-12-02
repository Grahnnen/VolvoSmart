/**
 * Remote command model.
 *
 * Lifecycle (driven by the backend, which talks MQTT to the gateway):
 *
 *   pending  – created in the app, request in flight to the API
 *   sent     – API accepted it and published it to the vehicle
 *   acknowledged – the in-car gateway confirmed it received the command
 *   completed – vehicle feedback confirms the requested outcome
 *   failed   – gateway or vehicle reported a problem
 *   timeout  – no acknowledgement / feedback within the allowed window
 *
 * "acknowledged" does NOT mean the heater is running. Only `completed`
 * (backed by heater feedback in the telemetry) means that.
 */
export type CommandType = 'heater.start' | 'heater.stop';

export type CommandStatus = 'pending' | 'sent' | 'acknowledged' | 'completed' | 'failed' | 'timeout';

export interface CommandRequest {
  type: CommandType;
  /** Optional parameters, e.g. heater run time. */
  params?: Record<string, number | string | boolean>;
}

export interface CommandRecord {
  id: string;
  type: CommandType;
  status: CommandStatus;
  createdAt: string;
  updatedAt: string;
  /** Set when the gateway acknowledged; kept even if the command later fails. */
  acknowledgedAt?: string | null;
  message?: string;
}

export const ACTIVE_COMMAND_STATUSES: CommandStatus[] = ['pending', 'sent', 'acknowledged'];

export const isCommandActive = (c: CommandRecord | null | undefined): c is CommandRecord =>
  !!c && ACTIVE_COMMAND_STATUSES.includes(c.status);

/** Commands created in the app that never reached the API carry this id prefix. */
export const LOCAL_COMMAND_PREFIX = 'local-';

export const isUnsentCommand = (c: CommandRecord) => c.id.startsWith(LOCAL_COMMAND_PREFIX);
