// VolvoSmart gateway: the car side of docs/mqtt-contract.md.
//
// Rules this file keeps:
//   - The relay is LOW unless a command asks for a pulse. Boot, crashes and sleep leave it LOW.
//   - "heater" in telemetry comes only from the heater's own on-wire (opto channel 1).
//   - The heater's timer decides when it stops; we never hold the relay.
//   - After 3 days without ignition, or a low battery, everything sleeps except a wake timer.

#include <Arduino.h>
#include <ArduinoJson.h>
#include <esp_sleep.h>
#include <driver/rtc_io.h>

#include "config.h"
#include "io.h"
#include "link.h"
#include "credentials.h"

static const char* TOPIC_CMD = "volvosmart/" VEHICLE_ID "/cmd";
static const char* TOPIC_ACK = "volvosmart/" VEHICLE_ID "/cmd/ack";
static const char* TOPIC_TELEMETRY = "volvosmart/" VEHICLE_ID "/telemetry";
static const char* TOPIC_STATUS = "volvosmart/" VEHICLE_ID "/status";

// ---------- state ----------

enum class HeaterState { Off, Running, Fault };

static HeaterState heaterState = HeaterState::Off;
static const char* heaterFault = nullptr;
static bool waitingForStart = false;  // a start pulse was sent, the on-wire has not answered yet
static uint32_t startPulseAt = 0;

static uint32_t lastActivityMs = 0;  // ignition on, heater running or a command
static uint32_t lowVoltsSince = 0;
static bool timerWake = false;       // woke for the 12-hour check-in only
static uint32_t connectedAt = 0;

static bool online = false;
static uint32_t nextConnectAt = 0;
static uint32_t backoffMs = RECONNECT_MIN_MS;
static uint8_t failedConnects = 0;

static uint32_t lastTelemetryAt = 0;
static bool telemetryDue = true;

static int32_t unixOffset = 0;  // unix time = unixOffset + millis()/1000, when known
static bool haveTime = false;

// Last command ids, to ignore QoS 1 redeliveries.
static char seenIds[8][40];
static uint8_t seenNext = 0;

// The MQTT callback only copies the command; loop() acts on it outside the modem's read.
static char pendingCmd[512];
static volatile bool cmdPending = false;

// ---------- helpers ----------

static uint32_t nowUnix() { return haveTime ? unixOffset + millis() / 1000 : 0; }

static void markActive() { lastActivityMs = millis(); }

static bool seenBefore(const char* id) {
  for (auto& s : seenIds)
    if (strcmp(s, id) == 0) return true;
  strlcpy(seenIds[seenNext], id, sizeof(seenIds[0]));
  seenNext = (seenNext + 1) % 8;
  return false;
}

static const char* heaterText() {
  switch (heaterState) {
    case HeaterState::Running: return "running";
    case HeaterState::Fault: return "fault";
    default: return "off";
  }
}

static void publishAck(const char* id, const char* failMessage) {
  JsonDocument doc;
  doc["id"] = id;
  doc["status"] = failMessage ? "failed" : "acknowledged";
  if (failMessage) doc["message"] = failMessage;
  char out[192];
  serializeJson(doc, out, sizeof(out));
  if (online) mqttPublish(TOPIC_ACK, out, false);
  Serial.printf("[cmd] ack %s\n", out);
}

static void publishTelemetry() {
  JsonDocument doc;
  doc["heater"] = heaterText();
  if (heaterFault) doc["heaterFault"] = heaterFault;
  else doc["heaterFault"] = nullptr;
  doc["interiorTemperatureC"] = nullptr;  // no sensor yet (SHT31 is optional)
  doc["batteryVoltage"] = roundf(batteryVolts() * 100) / 100;
  doc["ignition"] = ignitionLine.active() ? "on" : "off";
  doc["network"] = "LTE";
  int dbm = modemSignalDbm();
  if (dbm == INT16_MIN) doc["signalDbm"] = nullptr;
  else doc["signalDbm"] = dbm;

  char out[256];
  serializeJson(doc, out, sizeof(out));
  if (mqttPublish(TOPIC_TELEMETRY, out, false)) {
    lastTelemetryAt = millis();
    telemetryDue = false;
  }
  Serial.printf("[telemetry] %s\n", out);
}

// ---------- heater ----------

static void updateHeater() {
  bool running = heaterLine.active();
  HeaterState before = heaterState;

  if (running) {
    heaterState = HeaterState::Running;
    heaterFault = nullptr;
    waitingForStart = false;
  } else if (waitingForStart && millis() - startPulseAt > HEATER_VERIFY_MS) {
    // We pulsed, the heater never reported running. Its own fault lamp may say why.
    heaterState = HeaterState::Fault;
    heaterFault = "no_start_confirmation";
    waitingForStart = false;
  } else if (heaterState == HeaterState::Running) {
    heaterState = HeaterState::Off;
  }

  if (heaterState != before) {
    Serial.printf("[heater] %s\n", heaterText());
    telemetryDue = true;
  }
  if (running) markActive();
}

static void handleCommand(const char* json) {
  JsonDocument doc;
  if (deserializeJson(doc, json)) {
    Serial.println("[cmd] not JSON, ignored");
    return;
  }
  const char* id = doc["id"] | "";
  const char* type = doc["type"] | "";
  uint32_t issuedAt = doc["issuedAt"] | 0;  // unix seconds, optional
  if (!*id) return;

  markActive();
  if (seenBefore(id)) {
    Serial.printf("[cmd] %s again, already handled\n", id);
    return;
  }

  if (issuedAt && haveTime) {
    int32_t age = (int32_t)(nowUnix() - issuedAt);
    if (age > (int32_t)CMD_MAX_AGE_S) {
      publishAck(id, "expired");
      return;
    }
  }

  bool running = heaterLine.active();

  if (strcmp(type, "heater.start") == 0) {
    if (running) {  // already on: telemetry "running" completes the command
      publishAck(id, nullptr);
      telemetryDue = true;
      return;
    }
    if (!ignitionLine.active() && batteryVolts() < START_MIN_VOLTS) {
      publishAck(id, "battery_low");
      return;
    }
    if (!relayPulse(RELAY_PULSE_MS)) {
      publishAck(id, "busy");
      return;
    }
    waitingForStart = true;
    startPulseAt = millis();
    heaterFault = nullptr;
    if (heaterState == HeaterState::Fault) heaterState = HeaterState::Off;
    publishAck(id, nullptr);
    return;
  }

  if (strcmp(type, "heater.stop") == 0) {
    if (!running) {
      waitingForStart = false;
      publishAck(id, nullptr);
      telemetryDue = true;
      return;
    }
    if (!relayPulse(RELAY_PULSE_MS)) {
      publishAck(id, "busy");
      return;
    }
    publishAck(id, nullptr);
    return;
  }

  publishAck(id, "unknown_command");
}

static void onMessage(const char* topic, const uint8_t* payload, uint32_t length) {
  if (strcmp(topic, TOPIC_CMD) != 0 || cmdPending) return;
  uint32_t n = length < sizeof(pendingCmd) - 1 ? length : sizeof(pendingCmd) - 1;
  memcpy(pendingCmd, payload, n);
  pendingCmd[n] = '\0';
  cmdPending = true;
}

// ---------- link ----------

static void connect() {
  Serial.println("[link] connecting");
  bool ok = mqttConnect(VEHICLE_ID, TOPIC_STATUS, "offline", onMessage) &&
            mqttSubscribe(TOPIC_CMD) && mqttPublish(TOPIC_STATUS, "online", true);
  if (ok) {
    online = true;
    connectedAt = millis();
    failedConnects = 0;
    backoffMs = RECONNECT_MIN_MS;
    telemetryDue = true;
    if (!haveTime) {
      uint32_t t = modemUnixTime();
      if (t) {
        unixOffset = t - millis() / 1000;
        haveTime = true;
      }
    }
    Serial.println("[link] online");
    return;
  }

  // Back off so a broken link cannot drain the data plan or the battery.
  failedConnects++;
  nextConnectAt = millis() + backoffMs;
  Serial.printf("[link] failed %u times, next try in %lu s\n", failedConnects,
                (unsigned long)(backoffMs / 1000));
  backoffMs = min(backoffMs * 2, RECONNECT_MAX_MS);

  if (failedConnects % FAILS_BEFORE_MODEM_RESTART == 0) {
    Serial.println("[link] restarting the modem");
    modemPowerOff(false);
    if (modemPowerOn()) modemWaitNetwork(120000);
  }
}

static void maintainLink() {
  if (online && !mqttConnected()) {
    Serial.println("[link] lost");
    online = false;
    nextConnectAt = millis();
  }
  if (!online && (int32_t)(millis() - nextConnectAt) >= 0) connect();
}

// ---------- sleep ----------

static void goToSleep(const char* reason) {
  Serial.printf("[sleep] %s\n", reason);
  if (online) {
    mqttPublish(TOPIC_STATUS, "sleeping", true);
    mqttDisconnect();  // a clean disconnect: the broker does not send "offline"
  }
  modemPowerOff(true);

  digitalWrite(RELAY_PIN, LOW);  // the 10k pull-down keeps it LOW once the pin lets go

  // Wake on ignition (GPIO32 is an RTC pin) and on the check-in timer.
  rtc_gpio_init((gpio_num_t)IGNITION_PIN);
  rtc_gpio_set_direction((gpio_num_t)IGNITION_PIN, RTC_GPIO_MODE_INPUT_ONLY);
  if (SENSE_ACTIVE_LOW) {
    rtc_gpio_pullup_en((gpio_num_t)IGNITION_PIN);
    rtc_gpio_pulldown_dis((gpio_num_t)IGNITION_PIN);
  } else {
    rtc_gpio_pulldown_en((gpio_num_t)IGNITION_PIN);
    rtc_gpio_pullup_dis((gpio_num_t)IGNITION_PIN);
  }
  esp_sleep_enable_ext0_wakeup((gpio_num_t)IGNITION_PIN, SENSE_ACTIVE_LOW ? 0 : 1);
  esp_sleep_enable_timer_wakeup(SLEEP_WAKE_INTERVAL_S * 1000000ULL);

  Serial.flush();
  esp_deep_sleep_start();
}

static void checkSleep() {
  if (ignitionLine.active() || heaterLine.active() || relayBusy() || waitingForStart) {
    lowVoltsSince = 0;
    return;
  }
  uint32_t now = millis();

  // A check-in wake: report once, listen for commands for a short while, then sleep again.
  if (timerWake) {
    bool reported = online && !telemetryDue && now - connectedAt > AWAKE_WINDOW_MS;
    if (reported && now - lastActivityMs > AWAKE_WINDOW_MS) goToSleep("check-in done");
    if (!online && now > 3UL * 60 * 1000) goToSleep("no network on check-in");
  }

  if ((uint64_t)(now - lastActivityMs) / 1000 >= IDLE_BEFORE_SLEEP_S) goToSleep("3 days without ignition");

  static uint32_t lastVoltsCheck = 0;
  if (now - lastVoltsCheck < 1000) return;
  lastVoltsCheck = now;
  if (batteryVolts() < SLEEP_LOW_VOLTS) {
    if (!lowVoltsSince) lowVoltsSince = now ? now : 1;
    if (now - lowVoltsSince >= LOW_VOLTS_HOLD_MS) goToSleep("battery low");
  } else {
    lowVoltsSince = 0;
  }
}

// ---------- Arduino ----------

void setup() {
  ioBegin();  // relay LOW first
  Serial.begin(115200);
  delay(50);

  esp_sleep_wakeup_cause_t cause = esp_sleep_get_wakeup_cause();
  timerWake = cause == ESP_SLEEP_WAKEUP_TIMER;
  if (cause == ESP_SLEEP_WAKEUP_EXT0) rtc_gpio_deinit((gpio_num_t)IGNITION_PIN);
  ignitionLine.begin();  // the pin was an RTC pin while sleeping
  modemReleaseSleepHold();

  Serial.printf("\nVolvoSmart %s, wake cause %d, battery %.2f V\n", VEHICLE_ID, cause, batteryVolts());

  markActive();

  if (!modemPowerOn()) Serial.println("[modem] no answer to AT");
  else modemWaitNetwork(120000);
  nextConnectAt = millis();
}

void loop() {
  ioLoop();
  heaterLine.update();
  if (ignitionLine.update()) {
    Serial.printf("[ignition] %s\n", ignitionLine.active() ? "on" : "off");
    telemetryDue = true;
  }
  if (ignitionLine.active()) {
    markActive();
    timerWake = false;  // a real wake now: the normal 3-day rule applies
  }
  updateHeater();  // follows the on-wire and checks the start timeout

  maintainLink();
  if (online) {
    mqttPoll(50);
    if (cmdPending) {
      handleCommand(pendingCmd);
      cmdPending = false;
    }
    uint32_t every = (heaterLine.active() || ignitionLine.active()) ? TELEMETRY_ACTIVE_MS : TELEMETRY_IDLE_MS;
    if (telemetryDue || millis() - lastTelemetryAt >= every) publishTelemetry();
  }

  checkSleep();
  delay(10);
}
