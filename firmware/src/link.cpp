#include "link.h"

#include "board.h"  // before TinyGSM: picks the A7670 driver
#include <TinyGsmClient.h>
#include <driver/gpio.h>

#include "credentials.h"

static TinyGsm modem(SerialAT);
static const uint8_t MQTT_CLIENT = 0;

void modemReleaseSleepHold() {
  gpio_hold_dis((gpio_num_t)MODEM_RESET_PIN);
  gpio_deep_sleep_hold_dis();
}

bool modemPowerOn() {
  SerialAT.begin(MODEM_BAUDRATE, SERIAL_8N1, MODEM_RX_PIN, MODEM_TX_PIN);

  // Same order as LilyGO's examples for this board.
  pinMode(BOARD_POWERON_PIN, OUTPUT);
  digitalWrite(BOARD_POWERON_PIN, HIGH);

  pinMode(MODEM_RESET_PIN, OUTPUT);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);
  delay(100);
  digitalWrite(MODEM_RESET_PIN, MODEM_RESET_LEVEL);
  delay(2600);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);

  pinMode(MODEM_DTR_PIN, OUTPUT);
  digitalWrite(MODEM_DTR_PIN, LOW);  // LOW keeps the modem awake

  pinMode(BOARD_PWRKEY_PIN, OUTPUT);
  digitalWrite(BOARD_PWRKEY_PIN, LOW);
  delay(100);
  digitalWrite(BOARD_PWRKEY_PIN, HIGH);
  delay(MODEM_POWERON_PULSE_WIDTH_MS);
  digitalWrite(BOARD_PWRKEY_PIN, LOW);

  for (int i = 0; i < 30; i++) {
    if (modem.testAT(1000)) return true;
  }
  return false;
}

bool modemWaitNetwork(uint32_t timeoutMs) {
  uint32_t start = millis();
  while (modem.getSimStatus(2000) != SIM_READY) {
    if (millis() - start > timeoutMs) {
      Serial.println("[modem] SIM not ready. Is the PIN code off?");
      return false;
    }
  }

  while (true) {
    RegStatus s = modem.getRegistrationStatus();
    if (s == REG_OK_HOME || s == REG_OK_ROAMING) break;
    if (s == REG_DENIED) {
      Serial.println("[modem] registration denied");
      return false;
    }
    if (millis() - start > timeoutMs) return false;
    delay(1000);
  }

  if (!modem.setNetworkActive(SIM_APN)) {
    Serial.println("[modem] could not open the data connection");
    return false;
  }
  Serial.printf("[modem] online, IP %s\n", modem.getLocalIP().c_str());
  return true;
}

void modemPowerOff(bool forSleep) {
  modem.poweroff();  // AT+CPOF: lets the modem detach from the network properly
  delay(3000);
  digitalWrite(BOARD_POWERON_PIN, LOW);
  if (!forSleep) {
    delay(1000);
    return;
  }

  // GPIO5 floats during deep sleep and can start the modem by itself (LilyGO issue #85).
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);
  gpio_hold_en((gpio_num_t)MODEM_RESET_PIN);
  gpio_deep_sleep_hold_en();
}

int modemSignalDbm() {
  int16_t csq = modem.getSignalQuality();
  if (csq <= 0 || csq == 99) return INT16_MIN;
  return -113 + 2 * csq;
}

// Days since 1970-01-01 for a civil date (Howard Hinnant's algorithm).
static int32_t daysFromCivil(int y, unsigned m, unsigned d) {
  y -= m <= 2;
  const int era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = (unsigned)(y - era * 400);
  const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + (int32_t)doe - 719468;
}

uint32_t modemUnixTime() {
  int y, mo, d, h, mi, s;
  float tz;  // quarter hours from UTC, as AT+CCLK reports it
  if (!modem.getNetworkTime(&y, &mo, &d, &h, &mi, &s, &tz)) return 0;
  if (y < 2025) return 0;  // the modem's clock was never set by the network
  int64_t local = (int64_t)daysFromCivil(y, mo, d) * 86400 + h * 3600 + mi * 60 + s;
  return (uint32_t)(local - (int64_t)(tz * 15 * 60));
}

String modemInfo() {
  String res;
  modem.sendAT("I");
  modem.waitResponse(5000UL, res);
  return res;
}

bool mqttConnect(const char* clientId, const char* willTopic, const char* willMessage,
                 MessageHandler onMessage) {
  if (!modem.mqtt_begin(true, true)) {  // TLS, with SNI (hosted brokers need it)
    Serial.println("[mqtt] could not start the modem's MQTT client");
    return false;
  }
  modem.mqtt_set_rx_buffer_size(1024);
  modem.mqtt_set_certificate(MQTT_CA_PEM);  // after begin: begin clears it
  modem.setWillMessage(willTopic, willMessage, 1);
  modem.mqtt_set_callback(onMessage);

  if (!modem.mqtt_connect(MQTT_CLIENT, MQTT_HOST, MQTT_PORT, clientId, MQTT_USER, MQTT_PASS, 60)) {
    Serial.println("[mqtt] connect failed (certificate, user/password or host?)");
    return false;
  }
  return true;
}

bool mqttConnected() { return modem.mqtt_connected(MQTT_CLIENT); }

bool mqttPublish(const char* topic, const char* payload, bool retain) {
  return modem.mqtt_publish(MQTT_CLIENT, topic, payload, 1, 60, retain ? 1 : 0);
}

bool mqttSubscribe(const char* topic) { return modem.mqtt_subscribe(MQTT_CLIENT, topic, 1); }

void mqttPoll(uint32_t waitMs) { modem.mqtt_handle(waitMs); }

void mqttDisconnect() {
  modem.mqtt_disconnect(MQTT_CLIENT, 60);
  modem.mqtt_end();
}
