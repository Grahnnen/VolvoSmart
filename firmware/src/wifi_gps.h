#pragma once
#include "modem_boot.h"

// Only the receiver task touches SerialAT. The HTTPS task never waits on the modem.
namespace benchGps {
struct Sample {
  char gga[128];
  uint32_t received;
  const char* state;
};
static Sample latest = {{}, 0, "starting"};
static portMUX_TYPE guard = portMUX_INITIALIZER_UNLOCKED;

// GSV is sent as a burst of numbered fragments across several constellations.
// Keep a whole burst so the slower HTTPS poll cannot sample only its last line.
struct Sky {
  char lines[4096];
  uint32_t received;
};
static Sky visible = {};

static void readSky(Sky& sky) {
  portENTER_CRITICAL(&guard);
  sky = visible;
  portEXIT_CRITICAL(&guard);
  if (millis() - sky.received > 10000) sky.lines[0] = 0;
}

static Sample read() {
  portENTER_CRITICAL(&guard);
  Sample sample = latest;
  portEXIT_CRITICAL(&guard);
  if (sample.gga[0] && millis() - sample.received > 5000) {
    sample.gga[0] = 0;
    sample.state = "unavailable";
  }
  return sample;
}

static void publish(const char* state, const char* sentence = "") {
  Sample sample = {{}, millis(), state};
  strlcpy(sample.gga, sentence, sizeof(sample.gga));
  portENTER_CRITICAL(&guard);
  latest = sample;
  portEXIT_CRITICAL(&guard);
}

// The PC checks checksums and field ranges. Forward only GGA and GSV.
static void capture() {
  char line[128];
  size_t used = 0;
  static Sky burst;
  size_t bytes = 0;
  uint32_t last = millis();
  while (millis() - last < 15000) {
    // At 1 Hz leave a quiet gap for the last GSV fragment. Discard overflow.
    if (bytes && millis() - burst.received >= 300) {
      burst.lines[bytes < sizeof(burst.lines) ? bytes - 1 : 0] = 0;
      portENTER_CRITICAL(&guard);
      visible = burst;
      portEXIT_CRITICAL(&guard);
      bytes = 0;
    }
    while (SerialAT.available()) {
      int c = SerialAT.read();
      if (c == '$') used = 0;
      if (c == '\r' || c == '\n') {
        line[used] = 0;
        if (used > 9 && line[0] == '$') {
          if (!strncmp(line + 3, "GGA,", 4)) {
            publish("receiving", line);
            last = millis();
          } else if (!strncmp(line + 3, "GSV,", 4)) {
            if (bytes + used + 1 < sizeof(burst.lines)) {
              memcpy(burst.lines + bytes, line, used);
              bytes += used;
              burst.lines[bytes++] = '\n';
            } else {
              bytes = sizeof(burst.lines);
            }
            burst.received = millis();
          }
        }
        used = 0;
      } else if (c >= 32 && c <= 126 && used < sizeof(line) - 1) {
        line[used++] = char(c);
      } else {
        used = 0;
      }
    }
    delay(10);
  }
}

static void run(void*) {
  static TinyGsm modem(SerialAT);
  SerialAT.setRxBufferSize(2048);
  for (;;) {
    if (bootA7670(modem)) {
      // A7670E-FASE has integrated GNSS. No SIM, AGPS or LTE session required.
      if (modem.isEnableGPS() || modem.enableGPS() || modem.isEnableGPS()) {
        modem.setGPSBaud(115200);
        modem.setGPSMode(GNSS_MODE_GPS_BDS_GALILEO_SBAS_QZSS);
        modem.configNMEASentence(NMEA_GPGGA | NMEA_GPGSA | NMEA_GPGSV | NMEA_GPRMC);
        modem.setGPSOutputRate(1);
        modem.enableNMEA();
        capture();
      }
    }
    publish("unavailable");
    delay(15000);
  }
}

static void start() {
  if (xTaskCreate(run, "bench-gps", 6144, nullptr, 1, nullptr) != pdPASS)
    publish("unavailable");
}
}  // namespace benchGps
