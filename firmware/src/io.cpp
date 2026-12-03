#include "io.h"

#include "config.h"

SenseLine heaterLine(HEATER_SENSE_PIN, SENSE_STABLE_MS);
SenseLine ignitionLine(IGNITION_PIN, SENSE_STABLE_MS);

static bool pulseActive = false;
static uint32_t pulseStart = 0;
static uint32_t pulseLength = 0;

void ioBegin() {
  digitalWrite(RELAY_PIN, LOW);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);

  heaterLine.begin();
  ignitionLine.begin();

  analogReadResolution(12);
  analogSetPinAttenuation(BATTERY_ADC_PIN, ADC_11db);  // up to about 3.1 V at the pin
}

bool relayPulse(uint32_t ms) {
  if (pulseActive) return false;
  pulseActive = true;
  pulseStart = millis();
  pulseLength = ms;
  digitalWrite(RELAY_PIN, HIGH);
  return true;
}

bool relayBusy() { return pulseActive; }

void SenseLine::begin() {
  // The opto module has its own pull-ups on most boards; the internal one only makes
  // sure a loose wire reads as "inactive" when SENSE_ACTIVE_LOW is true.
  pinMode(pin_, SENSE_ACTIVE_LOW ? INPUT_PULLUP : INPUT_PULLDOWN);
  last_ = rawActive();
  stable_ = last_;  // trust the first reading so boot does not look like a change
  since_ = millis();
}

bool SenseLine::rawActive() const {
  bool high = digitalRead(pin_) == HIGH;
  return SENSE_ACTIVE_LOW ? !high : high;
}

bool SenseLine::update() {
  bool now = rawActive();
  uint32_t t = millis();
  if (now != last_) {
    last_ = now;
    since_ = t;
    return false;
  }
  if (now != stable_ && t - since_ >= stableMs_) {
    stable_ = now;
    return true;
  }
  return false;
}

void ioLoop() {
  if (pulseActive && millis() - pulseStart >= pulseLength) {
    digitalWrite(RELAY_PIN, LOW);
    pulseActive = false;
  }
}

float batteryVolts() {
  uint32_t sum = 0;
  const int n = 32;
  for (int i = 0; i < n; i++) sum += analogReadMilliVolts(BATTERY_ADC_PIN);
  float pinVolts = (sum / (float)n) / 1000.0f;
  return pinVolts * DIVIDER_RATIO * BATTERY_CAL;
}
