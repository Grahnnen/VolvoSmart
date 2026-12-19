// Isolated Wi-Fi and GNSS desk test. No mobile data or vehicle commands.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <WiFi.h>
#include <esp_https_server.h>
#include <esp_timer.h>
#include <atomic>
#include "config.h"
#include "wifi_gps.h"

namespace {
constexpr int ARM_BUTTON = 0;  // IO0 on the ESP32 side, only after boot
constexpr uint32_t ARM_MS = 30000;
std::atomic<uint32_t> armedAt{0};
esp_timer_handle_t pulseTimer;
httpd_handle_t server;
String certificate, key, authorization;
char serialLine[4096];
size_t received = 0;
bool joining = false;
uint32_t joinStarted = 0;

bool armed(uint32_t t) { return t != 0 && millis() - t < ARM_MS; }

bool authenticated(httpd_req_t* req) {
  char value[80];
  if (httpd_req_get_hdr_value_str(req, "Authorization", value, sizeof(value)) != ESP_OK ||
      authorization.length() != 71 || strlen(value) != authorization.length()) return false;
  uint8_t diff = 0;
  for (size_t i = 0; i < authorization.length(); ++i) diff |= value[i] ^ authorization[i];
  return diff == 0;
}

void finishPulse(void*) { digitalWrite(RELAY_PIN, LOW); }

esp_err_t serve(httpd_req_t* req) {
  if (!authenticated(req)) return httpd_resp_send_err(req, HTTPD_401_UNAUTHORIZED, "Unauthorized");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  httpd_resp_set_type(req, "application/json");
  if (req->method == HTTP_POST) {
    // A real button press authorises one pulse only, including after a lost reply.
    if (!armed(armedAt.exchange(0)) || esp_timer_is_active(pulseTimer)) {
      httpd_resp_set_status(req, "409 Conflict");
      return httpd_resp_sendstr(req, "{\"pulse\":false}");
    }
    digitalWrite(RELAY_PIN, HIGH);
    if (esp_timer_start_once(pulseTimer, RELAY_PULSE_MS * 1000ULL) != ESP_OK) {
      finishPulse(nullptr);
      return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Timer unavailable");
    }
    return httpd_resp_sendstr(req, "{\"pulse\":true}");
  }
  const auto gps = benchGps::read();
  JsonDocument status;
  status["version"] = 1;
  status["rssi"] = WiFi.RSSI();
  status["uptimeSeconds"] = millis() / 1000;
  status["armed"] = armed(armedAt.load());
  status["gpsState"] = gps.state;
  if (gps.gga[0]) {
    status["gga"] = gps.gga;
    status["gpsAgeMs"] = millis() - gps.received;
  }
  // httpd runs these handlers serially. Keep large response buffers off its stack.
  static benchGps::Sky sky;
  benchGps::readSky(sky);
  if (sky.lines[0]) {
    status["gsv"] = sky.lines;
    status["gsvAgeMs"] = millis() - sky.received;
  }
  static char out[5120];
  const auto length = serializeJson(status, out, sizeof(out));
  if (status.overflowed() || length >= sizeof(out))
    return httpd_resp_send_err(req, HTTPD_500_INTERNAL_SERVER_ERROR, "Status unavailable");
  return httpd_resp_send(req, out, length);
}

bool startServer() {
  httpd_ssl_config_t cfg = HTTPD_SSL_CONFIG_DEFAULT();
  cfg.cacert_pem = (const uint8_t*)certificate.c_str();
  cfg.cacert_len = certificate.length() + 1;
  cfg.prvtkey_pem = (const uint8_t*)key.c_str();
  cfg.prvtkey_len = key.length() + 1;
  if (httpd_ssl_start(&server, &cfg) != ESP_OK) return false;
  httpd_uri_t route = {};
  route.uri = "/status";
  route.method = HTTP_GET;
  route.handler = serve;
  if (httpd_register_uri_handler(server, &route) != ESP_OK) return false;
  route.uri = "/relay";
  route.method = HTTP_POST;
  return httpd_register_uri_handler(server, &route) == ESP_OK;
}

void command(char* line) {
  if (!strcmp(line, "gsv")) {
    // Satellite diagnostics only. Never return GGA coordinates over USB.
    auto sky = new (std::nothrow) benchGps::Sky;
    if (sky) {
      benchGps::readSky(*sky);
      Serial.println(sky->lines[0] ? sky->lines : "GSV pending");
      delete sky;
    }
    return;
  }
  if (!strcmp(line, "gps")) {
    // USB diagnostics intentionally omit coordinates.
    Serial.printf("GPS %s\n", benchGps::read().state);
    return;
  }
  if (!strcmp(line, "hello")) {
    Serial.println("VOLVOSMART WIFI BENCH 1");
    return;
  }
  if (server || joining) {
    if (!strcmp(line, "status") && server && WiFi.isConnected())
      Serial.printf("ONLINE %s\n", WiFi.localIP().toString().c_str());
    else if (!strcmp(line, "reset")) ESP.restart();
    else Serial.println("BUSY");
    return;
  }
  if (!strcmp(line, "scan")) {
    int count = WiFi.scanNetworks();
    WiFi.scanDelete();
    Serial.printf("SCAN %d\n", count);  // never print names of nearby networks
    return;
  }
  JsonDocument doc;
  if (deserializeJson(doc, line)) { Serial.println("INVALID"); return; }
  const char* ssid = doc["ssid"] | "";
  const char* password = doc["password"] | "";
  const char* token = doc["token"] | "";
  if (!strlen(ssid) || strlen(ssid) > 32 || strlen(password) < 8 || strlen(password) > 63 ||
      strlen(token) != 64 || !doc["cert"].is<const char*>() || !doc["key"].is<const char*>()) {
    Serial.println("INVALID");
    return;
  }
  certificate = doc["cert"].as<const char*>();
  key = doc["key"].as<const char*>();
  authorization = String("Bearer ") + token;
  joining = true;
  joinStarted = millis();
  WiFi.begin(ssid, password);
  Serial.println("JOINING");
}
}  // namespace

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);
  pinMode(ARM_BUTTON, INPUT_PULLUP);
  Serial.begin(115200);
  esp_timer_create_args_t timer = {};
  timer.callback = finishPulse;
  timer.name = "relay";
  ESP_ERROR_CHECK(esp_timer_create(&timer, &pulseTimer));
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  benchGps::start();
  Serial.println("VOLVOSMART WIFI BENCH 1");
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\r') continue;
    if (c != '\n') {
      if (received < sizeof(serialLine)) serialLine[received++] = c;
      continue;
    }
    if (received && received < sizeof(serialLine)) {
      serialLine[received] = 0;
      command(serialLine);
    }
    memset(serialLine, 0, sizeof(serialLine));
    received = 0;
  }
  if (joining && WiFi.isConnected()) {
    joining = false;
    if (startServer()) Serial.printf("ONLINE %s\n", WiFi.localIP().toString().c_str());
    else { Serial.println("TLS_ERROR"); delay(250); ESP.restart(); }
  } else if (joining && millis() - joinStarted > 30000) {
    joining = false;
    WiFi.disconnect();
    Serial.println("WIFI_ERROR");
  }
  static uint32_t pressedAt = 0;
  if (!server || !WiFi.isConnected()) {
    armedAt.store(0);
    pressedAt = 0;
  } else if (digitalRead(ARM_BUTTON) == LOW) {
    if (!pressedAt) pressedAt = millis();
  } else if (pressedAt) {
    if (millis() - pressedAt >= 50 && !esp_timer_is_active(pulseTimer)) armedAt.store(millis());
    pressedAt = 0;
  }
  delay(10);
}
