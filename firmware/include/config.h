#pragma once
#include <stdint.h>

// ---- Our own wiring (hardware/kopplingsschema.svg) ----
constexpr int RELAY_PIN = 18;         // relay module S, with 10 kOhm to GND
constexpr int HEATER_SENSE_PIN = 19;  // opto channel 1: heater "on" wire
constexpr int IGNITION_PIN = 32;      // opto channel 2: ignition +15, also wakes the board
constexpr int BATTERY_ADC_PIN = 34;   // middle of the 100k / 22k divider

// The opto module's outputs most likely pull LOW when their input has 12 V.
// Check with the bench program before the car; flip this if it reads the other way.
constexpr bool SENSE_ACTIVE_LOW = true;

constexpr float DIVIDER_RATIO = (100.0f + 22.0f) / 22.0f;
// Measured volts / shown volts, from the bench program. Resistors are 5 %, so expect 0.95 to 1.05.
constexpr float BATTERY_CAL = 1.000f;

// ---- Heater ----
constexpr uint32_t RELAY_PULSE_MS = 500;       // ground pulse on the control wire, like the timer button
constexpr uint32_t SENSE_STABLE_MS = 2000;     // a line must be steady this long to count
constexpr uint32_t HEATER_VERIFY_MS = 90000;   // the heater must answer a pulse within this
constexpr float START_MIN_VOLTS = 12.2f;       // refuse to start below this (ignition off)

// ---- Sleep ----
constexpr uint64_t IDLE_BEFORE_SLEEP_S = 3ULL * 24 * 3600;  // 3 days without ignition
constexpr float SLEEP_LOW_VOLTS = 12.2f;                    // or a low battery ...
constexpr uint32_t LOW_VOLTS_HOLD_MS = 5UL * 60 * 1000;     // ... for this long
constexpr uint64_t SLEEP_WAKE_INTERVAL_S = 12ULL * 3600;    // check in every 12 hours
constexpr uint32_t AWAKE_WINDOW_MS = 90UL * 1000;           // stay up this long after a wake

// ---- Link ----
constexpr uint32_t TELEMETRY_ACTIVE_MS = 30UL * 1000;   // heater running or ignition on
constexpr uint32_t TELEMETRY_IDLE_MS = 120UL * 1000;    // parked, to save data
constexpr uint32_t CMD_MAX_AGE_S = 60;                  // drop older commands (needs issuedAt)
constexpr uint32_t RECONNECT_MIN_MS = 10UL * 1000;
constexpr uint32_t RECONNECT_MAX_MS = 30UL * 60 * 1000; // backoff cap, so a broken link cannot eat the data plan
constexpr uint8_t FAILS_BEFORE_MODEM_RESTART = 3;
