// USB-powered, no-load relay test. Does not understand vehicle commands.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <WiFi.h>
#include <mqtt_client.h>
#include <esp_timer.h>
#include <atomic>
#include "config.h"
#include <Preferences.h>

namespace {
Preferences prefs;
String ssid, psk, host, user, pass, ca;
bool decode(const String& packet, bool load) {
  JsonDocument d;
  if (deserializeJson(d,packet)) return false;
  for (auto k : {"ssid","psk","host","user","pass","ca"})
    if (!d[k].is<const char*>() || !strlen(d[k].as<const char*>())) return false;
  if (strlen(d["ssid"].as<const char*>()) > 32 || strlen(d["psk"].as<const char*>()) < 8 ||
      strlen(d["psk"].as<const char*>()) > 63 ||
      !strstr(d["ca"].as<const char*>(),"-----BEGIN CERTIFICATE-----")) return false;
  if (load) {
    ssid=d["ssid"].as<const char*>(); psk=d["psk"].as<const char*>();
    host=d["host"].as<const char*>(); user=d["user"].as<const char*>();
    pass=d["pass"].as<const char*>(); ca=d["ca"].as<const char*>();
  }
  return true;
}
constexpr int button = 0;
constexpr char cmd[] = "volvosmart/v945-001/cmd";
constexpr char telemetry[] = "volvosmart/v945-001/telemetry";
constexpr char status[] = "volvosmart/v945-001/status";
constexpr char ack[] = "volvosmart/v945-001/cmd/ack";
esp_mqtt_client_handle_t client;
esp_timer_handle_t timer;
std::atomic<bool> connected{false}, resetArm{true};
std::atomic<int> wifiReason{0};
std::atomic<int> brokerError{0};
struct Message { char text[257]; };
QueueHandle_t incoming;
char ticket[33]{};
uint32_t armedAt, lastReport;
bool dirty = true;

void finish(void*) { digitalWrite(RELAY_PIN, LOW); }
void disarm() { ticket[0] = 0; dirty = true; }
// Compare locally only. Never print an SSID or connect to a near match.
String plainName(const String& name) {
  String out;
  for(size_t i=0;i<name.length();++i) {
    char ch=name[i];
    if((ch>='a'&&ch<='z')||(ch>='A'&&ch<='Z')||(ch>='0'&&ch<='9')) out+=ch;
  }
  out.toLowerCase();
  return out;
}
void checkHotspot() {
  if(!incoming || WiFi.isConnected() || client) return;
  WiFi.setAutoReconnect(false);
  WiFi.disconnect(false,false);
  delay(150);
  int n=WiFi.scanNetworks(false,false,true,350);
  bool exact=false, similar=false;
  String target=plainName(ssid);
  for(int i=0;i<n;++i) {
    const String name=WiFi.SSID(i);
    if(name==ssid) exact=true;
    else if(target.length() && plainName(name)==target) similar=true;
  }
  WiFi.scanDelete();
  Serial.printf("DIAG hotspot=%s\n", n<0?"error":exact?"exact":similar?"similar":n?"absent":"no-signal");
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(),psk.c_str());
}
void event(void*, esp_event_base_t, int32_t id, void* data) {
  auto e = static_cast<esp_mqtt_event_handle_t>(data);
  if (id == MQTT_EVENT_CONNECTED) {
    brokerError=0;
    resetArm = true;
    esp_mqtt_client_subscribe(client, cmd, 0);
  } else if (id == MQTT_EVENT_SUBSCRIBED) {
    connected = true;
  } else if (id == MQTT_EVENT_ERROR && e->error_handle) {
    brokerError=e->error_handle->connect_return_code ? (int)e->error_handle->connect_return_code : -1;
  } else if (id == MQTT_EVENT_DISCONNECTED) {
    connected = false;
    resetArm = true;
  } else if (id == MQTT_EVENT_DATA && !e->retain && e->current_data_offset == 0 &&
             e->topic_len == sizeof(cmd)-1 && !memcmp(e->topic, cmd, sizeof(cmd)-1) &&
             e->data_len > 0 && e->data_len <= 256 && e->data_len == e->total_data_len) {
    Message m{};
    memcpy(m.text, e->data, e->data_len);
    xQueueSend(incoming, &m, 0);
  }
}

void startLink() {
  esp_mqtt_client_config_t cfg{};
  cfg.host=host.c_str(); cfg.port=8883; cfg.transport=MQTT_TRANSPORT_OVER_SSL;
  cfg.cert_pem=ca.c_str(); cfg.username=user.c_str(); cfg.password=pass.c_str();
  cfg.client_id="volvosmart-bench-v945-001";
  cfg.keepalive=20; cfg.lwt_topic=status; cfg.lwt_msg="offline";
  client=esp_mqtt_client_init(&cfg);
  if (!client) abort();
  ESP_ERROR_CHECK(esp_mqtt_client_register_event(client, MQTT_EVENT_ANY, event, nullptr));
  ESP_ERROR_CHECK(esp_mqtt_client_start(client));
}

void receive(Message& m) {
  JsonDocument d;
  if (!ticket[0] || deserializeJson(d,m.text) || !d["pulse"].is<const char*>() ||
      !d["issued"].is<int64_t>() || !d["ticket"].is<const char*>()) return;
  auto id=d["pulse"].as<const char*>();
  int64_t now=time(nullptr), issued=d["issued"].as<int64_t>();
  if (strlen(id)!=32 || strspn(id,"0123456789abcdef")!=32 ||
      issued < now-5 || issued > now+3 || strcmp(ticket,d["ticket"].as<const char*>()) ||
      millis()-armedAt>=30000 || !connected || resetArm || !WiFi.isConnected() ||
      esp_timer_is_active(timer)) return;
  disarm();
  digitalWrite(RELAY_PIN,HIGH);
  if (esp_timer_start_once(timer,RELAY_PULSE_MS*1000ULL)!=ESP_OK) {
    finish(nullptr);
    return;
  }
  esp_mqtt_client_publish(client,ack,id,0,0,0);
}
}

void setup() {
  digitalWrite(RELAY_PIN,LOW);
  pinMode(RELAY_PIN,OUTPUT);
  digitalWrite(RELAY_PIN,LOW);
  pinMode(button,INPUT_PULLUP);
  Serial.setRxBufferSize(4096);
  Serial.begin(115200);
  if (!prefs.begin("vs-bench",false) || !decode(prefs.getString("cfg",""),true)) {
    Serial.println("Not provisioned. Output disabled.");
    return;
  }
  esp_timer_create_args_t args{};
  args.callback=finish; args.name="bench";
  ESP_ERROR_CHECK(esp_timer_create(&args,&timer));
  incoming=xQueueCreate(2,sizeof(Message));
  if(!incoming) abort();
  WiFi.persistent(false);
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) {
    wifiReason=info.wifi_sta_disconnected.reason;
  }, ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(),psk.c_str());
  configTime(0,0,"pool.ntp.org","time.google.com");
}

void loop() {
  delay(10);
  static String line;
  while (Serial.available()) {
    char ch=Serial.read();
    if(ch=='\r') continue;
    if(ch!='\n') {
      if(line.length()<6144) line+=ch;
      continue;
    }
    if(line=="hello") Serial.println("VOLVOSMART MQTT BENCH 1");
    else if(line=="hotspot") checkHotspot();
    else if(line=="diag") Serial.printf("DIAG wifi=%d reason=%d mqtt=%d\n",
      (int)WiFi.status(),wifiReason.load(),brokerError.load());
    else if(line=="status") Serial.println(connected ? "MQTT ONLINE" :
      (!incoming ? "NOT CONFIGURED" : !WiFi.isConnected() ? "WIFI WAIT" :
       !client ? "CLOCK WAIT" : "MQTT WAIT"));
    else if(line=="forget" || (line.length()<6144 && decode(line,false))) {
      disarm();
      bool ok=line=="forget" ? prefs.clear() : prefs.putString("cfg",line)==line.length();
      Serial.println(ok ? "SAVED" : "WRITE FAILED");
      if(ok) { Serial.flush(); ESP.restart(); }
    } else Serial.println("INVALID");
    line="";
  }
  if(!incoming) return;
  static uint32_t retry=0, down=0;
  static bool released=false;
  if(!WiFi.isConnected() && millis()-retry>15000) { retry=millis(); WiFi.reconnect(); }
  if(!client && WiFi.isConnected() && time(nullptr)>1700000000) startLink();
  if(resetArm.exchange(false) || !connected || !WiFi.isConnected()) {
    disarm(); down=0; released=false; xQueueReset(incoming); return;
  }
  if(ticket[0] && millis()-armedAt>=30000) disarm();
  if(digitalRead(button)==LOW) {
    if(released && !down) down=millis();
  } else {
    released=true;
    if(down && millis()-down>=50 && millis()-down<3000 && !esp_timer_is_active(timer)) {
      armedAt=millis();
      for(int i=0;i<32;i+=8) snprintf(ticket+i,9,"%08x",(unsigned)esp_random());
      dirty=true;
    }
    down=0;
  }
  Message m;
  if(xQueueReceive(incoming,&m,0)) receive(m);
  if(dirty || millis()-lastReport>=5000) {
    dirty=false; lastReport=millis();
    JsonDocument d;
    d["Time"]=time(nullptr); d["Rssi"]=WiFi.RSSI();
    d["Uptime"]=millis()/1000; d["Ticket"]=ticket;
    char out[200]; serializeJson(d,out,sizeof(out));
    esp_mqtt_client_publish(client,telemetry,out,0,0,0);
  }
}
