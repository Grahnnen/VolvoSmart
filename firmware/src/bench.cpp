// Bench program: test the wiring on the desk before anything goes in the car.
// Build and upload with:  pio run -e bench -t upload  then  pio device monitor
//
// Type a letter in the serial monitor and press Enter:
//   s          show the inputs and the battery voltage every second (any key stops)
//   r          one relay pulse, the same length the car firmware uses
//   c 12.64    calibrate: type what the multimeter shows at the 12 V input
//   m          start the modem, show SIM, network, signal and network time
//   o          power the modem off again

#include <Arduino.h>

#include "config.h"
#include "io.h"
#include "link.h"

static bool streaming = false;
static uint32_t lastPrint = 0;

static void printHelp() {
  Serial.println();
  Serial.println("VolvoSmart bench");
  Serial.println("  s        show inputs and voltage every second");
  Serial.println("  r        relay pulse");
  Serial.println("  c 12.64  calibrate against the multimeter");
  Serial.println("  m        modem test");
  Serial.println("  o        modem off");
}

static void printInputs() {
  Serial.printf("heater on-wire: %-8s ignition: %-8s battery: %.2f V (pin %u mV)\n",
                heaterLine.rawActive() ? "ACTIVE" : "-", ignitionLine.rawActive() ? "ACTIVE" : "-",
                batteryVolts(), (unsigned)analogReadMilliVolts(BATTERY_ADC_PIN));
}

static void calibrate(float measured) {
  float shown = batteryVolts() / BATTERY_CAL;  // what an uncalibrated board reads
  if (measured < 5 || shown < 1) {
    Serial.println("Type the multimeter reading in volts, for example: c 12.64");
    return;
  }
  Serial.printf("Board reads %.3f V, multimeter %.3f V.\n", shown, measured);
  Serial.printf("Put this in include/config.h:  constexpr float BATTERY_CAL = %.3ff;\n", measured / shown);
}

static void modemTest() {
  Serial.println("Starting the modem (10 to 20 s) ...");
  if (!modemPowerOn()) {
    Serial.println("No answer. Check that USB gives enough current (2 A).");
    return;
  }
  Serial.println(modemInfo());
  if (!modemWaitNetwork(120000)) {
    Serial.println("No network. Check the SIM (PIN off), the LTE antenna and the APN in secrets.h.");
    return;
  }
  int dbm = modemSignalDbm();
  if (dbm == INT16_MIN) Serial.println("Signal: unknown");
  else Serial.printf("Signal: %d dBm (above -100 is fine)\n", dbm);
  uint32_t t = modemUnixTime();
  Serial.printf("Network time: %s\n", t ? String(t).c_str() : "not sent by the network");
}

void setup() {
  ioBegin();
  Serial.begin(115200);
  delay(500);
  modemReleaseSleepHold();
  printHelp();
}

void loop() {
  ioLoop();
  heaterLine.update();
  ignitionLine.update();

  if (Serial.available()) {
    String line = Serial.readStringUntil('\n');
    line.trim();
    if (streaming) {
      streaming = false;
      Serial.println("stopped");
    } else if (line == "s") {
      streaming = true;
    } else if (line == "r") {
      Serial.println(relayPulse(RELAY_PULSE_MS) ? "relay pulse" : "relay busy");
    } else if (line.startsWith("c")) {
      calibrate(line.substring(1).toFloat());
    } else if (line == "m") {
      modemTest();
    } else if (line == "o") {
      modemPowerOff(false);
      Serial.println("modem off");
    } else {
      printHelp();
    }
  }

  if (streaming && millis() - lastPrint >= 1000) {
    lastPrint = millis();
    printInputs();
  }
  delay(5);
}
