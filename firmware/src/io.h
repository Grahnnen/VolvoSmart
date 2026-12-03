#pragma once
#include <Arduino.h>

// Relay, opto inputs and battery voltage. Shared by the car and bench programs.

void ioBegin();  // call first in setup(): drives the relay LOW before anything else

// Relay pulse that ends by itself in ioLoop(). Returns false if a pulse is already running.
bool relayPulse(uint32_t ms);
bool relayBusy();

// A digital input that must hold a level for a while before it counts.
class SenseLine {
 public:
  SenseLine(int pin, uint32_t stableMs) : pin_(pin), stableMs_(stableMs) {}
  void begin();
  bool update();  // returns true when the stable value changed
  bool active() const { return stable_; }
  bool rawActive() const;

 private:
  int pin_;
  uint32_t stableMs_;
  bool stable_ = false;
  bool last_ = false;
  uint32_t since_ = 0;
};

extern SenseLine heaterLine;
extern SenseLine ignitionLine;

void ioLoop();  // ends relay pulses, debounces the lines

float batteryVolts();  // averaged, calibrated, at the battery
