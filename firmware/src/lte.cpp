// LTE gateway. One fresh request per pulse. There is no heater state sensor.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <esp_timer.h>
#include <atomic>
#include "config.h"
#include "modem_boot.h"

namespace {
// Single reader for the shared AT/GNSS UART. Strip unsolicited NMEA sentences
// before TinyGSM reads MQTT responses. Never log positions or command payloads.
struct GpsCapture {
  char sentence[128]{}, gga[128]{}, burst[4096]{}, sky[4096]{};
  size_t used=0,bytes=0;
  uint32_t fixTime=0,burstTime=0,skyTime=0;
  bool enabled=false,streaming=false,discard=false;
  void finishBurst() {
    if((bytes || discard) && millis()-burstTime>=300) {
      if(!discard && bytes) {
        burst[bytes-1]=0;
        memcpy(sky,burst,bytes);
        skyTime=burstTime;
      }
      bytes=0;
      discard=false;
    }
  }
  void consume(char ch) {
    if(ch=='$') used=0;
    if(ch!='\n') {
      if(ch!='\r' && used<sizeof(sentence)-1) sentence[used++]=ch;
      return;
    }
    sentence[used]=0;
    if(used>9 && !strncmp(sentence+3,"GGA,",4)) {
      strlcpy(gga,sentence,sizeof(gga));
      fixTime=millis();
    } else if(used>9 && !strncmp(sentence+3,"GSV,",4)) {
      finishBurst();
      if(bytes+used+1<=sizeof(burst)) {
        memcpy(burst+bytes,sentence,used);
        bytes+=used;
        burst[bytes++]='\n';
      } else discard=true;
      burstTime=millis();
    }
    used=0;
  }
} gps;

class ResultStream : public Stream {
  char line[64]{};
  size_t used=0;
public:
  int available() override {
    while(SerialAT.available() && (gps.used || SerialAT.peek()=='$')) {
      gps.consume(SerialAT.read());
    }
    return SerialAT.available();
  }
  int peek() override {return available()?SerialAT.peek():-1;}
  void flush() override {SerialAT.flush();}
  size_t write(uint8_t b) override {return SerialAT.write(b);}
  size_t write(const uint8_t* b,size_t n) override {return SerialAT.write(b,n);}
  int read() override {
    if(!available()) return -1;
    int ch=SerialAT.read();
    if(ch=='\n') {
      line[used]=0;
      int rc;
      if(sscanf(line,"+CMQTTCONNECT: 0,%d",&rc)==1) Serial.printf("[LTE] CONNECT result %d\n",rc);
      if(sscanf(line,"+CMQTTSTART: %d",&rc)==1) Serial.printf("[LTE] START result %d\n",rc);
      if(sscanf(line,"+CMQTTSUB: 0,%d",&rc)==1) Serial.printf("[LTE] SUB result %d\n",rc);
      if(sscanf(line,"+CMQTTPUB: 0,%d",&rc)==1) Serial.printf("[LTE] PUB result %d\n",rc);
      if(!strcmp(line,"RDY")) Serial.println("[LTE] MODEM RDY");
      used=0;
    } else if(ch>=32 && used<sizeof(line)-1) line[used++]=char(ch);
    return ch;
  }
} resultStream;
TinyGsm modem(resultStream);
constexpr char apn[] = "online.telia.se";
constexpr char vehicle[] = "v945-001";
constexpr char commands[] = "volvosmart/v945-001/cmd";
constexpr char ack[] = "volvosmart/v945-001/cmd/ack";
constexpr char telemetry[] = "volvosmart/v945-001/telemetry";
constexpr char statusTopic[] = "volvosmart/v945-001/status";
String host, user, password, ca;
const char* state = "BOOT";
bool configured, powered, online;
uint32_t due, lastReport;
uint32_t backoff = RECONNECT_MIN_MS;
uint8_t failures;
uint8_t gpsTimeouts;
char pending[40]{};
constexpr uint32_t cooldownMs=5000;
esp_timer_handle_t offTimer;
std::atomic<bool> pulseEnded{false};
char ticket[33]{}, previous[33]{}, receipt[33]{};
uint32_t issuedAt=0, previousAt=0, pulseAt=0;
bool cooling=false, dirty=false;

void endPulse(void*) {
  digitalWrite(RELAY_PIN,LOW);
  pulseEnded.store(true);
}

void disarm() { ticket[0]=previous[0]=0; dirty=true; }

// Use the card's monotonic clock. No dependence on carrier time or phone time.
// A request sent during a telemetry refresh may use the preceding ticket.
void rotateTicket() {
  strlcpy(previous,ticket,sizeof(previous));
  previousAt=issuedAt;
  issuedAt=millis();
  for(int i=0;i<32;i+=8) snprintf(ticket+i,9,"%08x",(unsigned)esp_random());
}

void report(const char* next) {
  if (strcmp(state,next)) Serial.printf("[LTE] %s\n",next);
  state=next;
}

// Only the MQTT fields of the USB provisioning record are used.
// Never print the record or pass untrusted delimiters into an AT command.
bool loadAccount() {
  Preferences store;
  if (!store.begin("vs-bench",true)) return false;
  String packet=store.getString("cfg","");
  store.end();
  JsonDocument d;
  if (deserializeJson(d,packet)) return false;
  for (auto k: {"host","user","pass","ca"}) if(!d[k].is<const char*>()) return false;
  host=d["host"].as<const char*>();
  user=d["user"].as<const char*>();
  password=d["pass"].as<const char*>();
  ca=d["ca"].as<const char*>();
  if(!host.endsWith(".emqxsl.com") || host.length()>128 ||
     strspn(host.c_str(),"0123456789abcdefghijklmnopqrstuvwxyz.-")!=host.length() ||
     user!="car-v945-001" || !password.length() || password.length()>128 ||
     !ca.startsWith("-----BEGIN CERTIFICATE-----") || ca.indexOf("-----END CERTIFICATE-----")<0) return false;
  for(size_t i=0;i<password.length();++i)
    if((unsigned char)password[i]<32 || password[i]=='"' || password[i]=='\\') return false;
  return true;
}

// USB-only credential update. Keep the paired broker, certificate and account.
bool replacePassword(const char* value) {
  if(!configured || online || strlen(value)<12 || strlen(value)>96) return false;
  for(auto p=value; *p; ++p)
    if(*p<33 || *p>126 || *p=='"' || *p=='\\' || *p==',') return false;
  Preferences store;
  if(!store.begin("vs-bench",false)) return false;
  JsonDocument d;
  if(deserializeJson(d,store.getString("cfg",""))) return false;
  d["pass"]=value;
  String packet;
  if(d.overflowed() || serializeJson(d,packet)!=measureJson(d)) return false;
  bool ok=store.putString("cfg",packet)==packet.length();
  store.end();
  return ok && loadAccount() && password==value;
}

void onCommand(const char* topic, const uint8_t* data, uint32_t len) {
  if(strcmp(topic,commands) || pending[0] || !len || len>512) return;
  JsonDocument d;
  if(deserializeJson(d,data,len)) return;
  if(d["type"]=="remote.pulse") {
    const char* key=d["ticket"] | "";
    if(!online || cooling || !ticket[0] || receipt[0] || strlen(key)!=32 ||
       !d["ageMs"].is<uint32_t>() || esp_timer_is_active(offTimer)) return;
    uint32_t now=millis(), age=d["ageMs"].as<uint32_t>();
    bool current=strcmp(ticket,key)==0;
    if(!current && (!previous[0] || strcmp(previous,key) || now-issuedAt>6000)) return;
    uint32_t elapsed=now-(current?issuedAt:previousAt);
    if(age>TELEMETRY_IDLE_MS+5000 || elapsed>age+5000 || elapsed+1000<age) return;
    strlcpy(receipt,key,sizeof(receipt));
    disarm();
    pulseAt=now;
    cooling=true;
    pulseEnded.store(false);
    digitalWrite(RELAY_PIN,HIGH);
    if(esp_timer_start_once(offTimer,1000000ULL)!=ESP_OK) {
      digitalWrite(RELAY_PIN,LOW);
      receipt[0]=0;
    }
    return;
  }
  const char* id=d["id"] | "";
  if(!*id || strlen(id)>=sizeof(pending) ||
     strspn(id,"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_")!=strlen(id)) return;
  strlcpy(pending,id,sizeof(pending));
}

// A76xx two-step subscription. Write exactly the advertised byte count.
bool mqttField(const char* cmd,const char* data,const char* suffix="") {
  modem.sendAT(cmd,strlen(data),suffix);
  if(modem.waitResponse(5000UL,">")!=1) return false;
  SerialAT.write((const uint8_t*)data,strlen(data));
  return modem.waitResponse(5000UL)==1;
}

bool subscribeCommands() {
  if(!mqttField("+CMQTTSUBTOPIC=0,",commands,",1")) return false;
  modem.sendAT("+CMQTTSUB=0");
  return modem.waitResponse(5000UL)==1 &&
         modem.waitResponse(15000UL,"+CMQTTSUB: 0,0")==1;
}

bool publish(const char* topic,const char* msg,bool retain=false) {
  if(!mqttField("+CMQTTTOPIC=0,",topic) || !mqttField("+CMQTTPAYLOAD=0,",msg)) return false;
  modem.sendAT("+CMQTTPUB=0,1,60,",retain?1:0);
  return modem.waitResponse(5000UL)==1 &&
         modem.waitResponse(15000UL,"+CMQTTPUB: 0,0")==1;
}

bool sendReport() {
  if(gps.streaming && !cooling) {
    modem.sendAT("+CGNSSTST=0");
    if(modem.waitResponse(1000UL)==1) gps.streaming=false;
  }
  JsonDocument d;
  d["heater"]="unknown";
  d["ignition"]="unknown";
  d["batteryVoltage"]=nullptr;
  d["interiorTemperatureC"]=nullptr;
  d["network"]="LTE";
  int csq=modem.getSignalQuality();
  gps.finishBurst();
  const bool fresh=gps.gga[0] && millis()-gps.fixTime<5000;
  d["gpsState"]=fresh?"receiving":gps.enabled?"starting":"unavailable";
  if(fresh) {
    d["gga"]=gps.gga;
    d["gpsAgeMs"]=millis()-gps.fixTime;
    if(gps.sky[0] && millis()-gps.skyTime<10000) {
      d["gsv"]=gps.sky;
      d["gsvAgeMs"]=millis()-gps.skyTime;
    }
  }
  Serial.printf("[LTE] GPS %s sky=%d streaming=%d\n",d["gpsState"].as<const char*>(),d["gsv"].is<const char*>(),gps.streaming);
  if(!cooling) rotateTicket();
  d["remoteTicket"]=ticket;
  d["uptimeSeconds"]=millis()/1000;
  if(csq>=0 && csq<=31) d["signalDbm"]=-113+2*csq;
  else d["signalDbm"]=nullptr;
  static char out[5120];
  if(d.overflowed() || measureJson(d)>=sizeof(out)) return false;
  serializeJson(d,out,sizeof(out));
  if(!publish(telemetry,out)) return false;
  dirty=false;
  lastReport=millis();
  return true;
}

void retry(const char* why) {
  disarm();
  receipt[0]=0;
  report(why);
  online=false;
  pending[0]=0;
  const bool silent=!modem.testAT(1200);
  if(silent || ++failures>=FAILS_BEFORE_MODEM_RESTART) {
    if(silent && gps.enabled && gpsTimeouts<2) ++gpsTimeouts;
    modem.poweroff();
    delay(3000);
    digitalWrite(BOARD_POWERON_PIN,LOW);
    powered=false;
    gps.streaming=gps.enabled=false;
    gps.gga[0]=gps.sky[0]=0;
    gps.used=gps.bytes=0;
    failures=0;
    backoff=RECONNECT_MIN_MS;
  }
  due=millis()+backoff;
  backoff=min(backoff*2,RECONNECT_MAX_MS);
}

void connectLte() {
  if(!powered) {
    report("MODEM START");
    if(!bootA7670(modem)) {report("MODEM NO AT");due=millis()+30000;return;}
    modem.sendAT("E0");
    if(modem.waitResponse()!=1) {report("MODEM INIT FAILED");due=millis()+30000;return;}
    powered=true;
    Serial.println("[LTE] MODEM AT OK");
  }
  // Match the complete state: NOT READY also ends in READY.
  modem.sendAT("+CMEE=1");
  modem.waitResponse();
  modem.sendAT("+CPIN?");
  String sim;
  int result=modem.waitResponse(3000UL,sim,"OK\r\n","ERROR\r\n","+CME ERROR:");
  int code=result==3 ? SerialAT.readStringUntil('\n').toInt() : -1;
  modem.sendAT("+CMEE=0");
  modem.waitResponse();
  if(result!=1 || sim.indexOf("+CPIN: READY")<0) {
    Serial.printf("[LTE] SIM response=%d CME=%d\n",result,code);
    if(sim.indexOf("+CPIN: SIM P")>=0 || code==11 || code==12) report("SIM PIN OR PUK");
    else if(code==10 || sim.indexOf("NOT INSERTED")>=0) report("SIM NOT INSERTED");
    else if(result==0) {retry("SIM QUERY TIMEOUT");return;}
    else report("WAIT SIM");
    due=millis()+10000;
    return;
  }
  if(!configured) {report("MQTT CONFIG MISSING");due=millis()+30000;return;}
  if(!gps.enabled && gpsTimeouts<2) {
    if(modem.isEnableGPS() || modem.enableGPS() || modem.isEnableGPS()) {
      modem.setGPSBaud(115200);
      modem.setGPSMode(GNSS_MODE_GPS_BDS_GALILEO_SBAS_QZSS);
      modem.configNMEASentence(NMEA_GPGGA | NMEA_GPGSV);
      modem.setGPSOutputRate(1);
      gps.enabled=true;
    }
    Serial.printf("[LTE] GPS enabled=%d\n",gps.enabled);
  }
  if(modem.getNetworkMode()!=MODEM_NETWORK_LTE && !modem.setNetworkMode(MODEM_NETWORK_LTE)) {
    retry("LTE MODE FAILED");return;
  }
  auto reg=modem.getRegistrationStatus();
  if(reg!=REG_OK_HOME && reg!=REG_OK_ROAMING) {
    if(reg==REG_DENIED) {retry("REGISTRATION DENIED");return;}
    report("SEARCHING LTE");
    due=millis()+5000;
    return;
  }
  report("OPENING DATA");
  if(!modem.setNetworkActive(apn)) {retry("DATA FAILED");return;}
  report("CONNECTING MQTT");
  if(!modem.mqtt_begin(true,true)) {
    retry("MQTT INIT FAILED");return;
  }
  if(!modem.mqtt_set_rx_buffer_size(1024)) {retry("MQTT BUFFER FAILED");return;}
  modem.mqtt_set_certificate(ca.c_str());
  modem.setWillMessage(statusTopic,"offline",1);
  modem.mqtt_set_callback(onCommand);
  if(!modem.mqtt_connect(0,host.c_str(),8883,vehicle,user.c_str(),password.c_str(),60)) {
    modem.sendAT("+CMQTTREL=0");
    modem.waitResponse(3000UL);
    retry("MQTT CONNECT FAILED");return;
  }
  // Collect a complete sky report before allowing incoming remote commands.
  if(gps.enabled) {
    gps.streaming=modem.enableNMEA();
    uint32_t started=millis();
    while(gps.streaming && millis()-started<2200) {
      while(resultStream.available()) resultStream.read();
      delay(5);
    }
    modem.sendAT("+CGNSSTST=0");
    if(modem.waitResponse(1000UL)==1) gps.streaming=false;
  }
  if(!subscribeCommands()) {retry("SUBSCRIBE FAILED");return;}
  if(!publish(statusTopic,"online",true)) {retry("STATUS FAILED");return;}
  if(!sendReport()) {retry("FIRST REPORT FAILED");return;}
  failures=0;
  backoff=RECONNECT_MIN_MS;
  online=true;
  report("ONLINE");
}
}

void setup() {
  digitalWrite(RELAY_PIN,LOW);
  pinMode(RELAY_PIN,OUTPUT);
  digitalWrite(RELAY_PIN,LOW);
  esp_timer_create_args_t timer{};
  timer.callback=endPulse;
  timer.name="remote-off";
  ESP_ERROR_CHECK(esp_timer_create(&timer,&offTimer));
  Serial.begin(115200);
  SerialAT.setRxBufferSize(8192);
  configured=loadAccount();
  Serial.println("VOLVOSMART LTE 1");
  Serial.printf("[LTE] APN %s | MQTT %s | REMOTE TOGGLE 1s\n",apn,configured?"CONFIGURED":"MISSING");
}

void loop() {
  static char line[112];
  static size_t n;
  while(Serial.available()) {
    char c=Serial.read();
    if(c=='\r') continue;
    if(c!='\n') {if(n<sizeof(line)-1)line[n++]=c;continue;}
    line[n]=0;n=0;
    if(!strncmp(line,"mqtt-pass ",10)) {
      bool saved=replacePassword(line+10);
      memset(line,0,sizeof(line));
      Serial.println(saved?"MQTT SAVED":"MQTT REJECTED");
      if(saved) {Serial.flush(); delay(200); ESP.restart();}
    }
    if(!strcmp(line,"hello")) Serial.println("VOLVOSMART LTE 1");
    if(!strcmp(line,"status")) Serial.printf("[LTE] %s | MQTT %s | %s | GPIO18=%d\n",state,configured?"CONFIGURED":"MISSING",ticket[0]?"ARMED":"DISARMED",digitalRead(RELAY_PIN));
  }
  if(!online) {
    if((int32_t)(millis()-due)>=0) connectLte();
    delay(20);
    return;
  }
  if(receipt[0]) {
    if(!pulseEnded.load()) {delay(5);return;}
    char msg[72];
    snprintf(msg,sizeof(msg),"{\"pulseDone\":\"%s\"}",receipt);
    receipt[0]=0;
    if(!publish(ack,msg)) {retry("ACK FAILED");return;}
    if(gps.enabled && !gps.streaming) gps.streaming=modem.enableNMEA();
  }
  if(!modem.mqtt_connected(0)) {retry("LINK LOST");return;}
  if(cooling && millis()-pulseAt>=cooldownMs) {cooling=false;dirty=true;}
  if(dirty) {
    if(!sendReport()) retry("TELEMETRY FAILED");
    return;
  }
  modem.mqtt_handle(100);
  if(receipt[0]) return;
  if(pending[0]) {
    char reply[160];
    snprintf(reply,sizeof(reply),"{\"id\":\"%s\",\"status\":\"failed\",\"message\":\"heater_feedback_unavailable\"}",pending);
    pending[0]=0;
    if(!publish(ack,reply)) {retry("ACK FAILED");return;}
  }
  if(gps.enabled && !gps.streaming && !cooling && millis()-lastReport>=TELEMETRY_IDLE_MS-5000) {
    gps.streaming=modem.enableNMEA();
  }
  if(millis()-lastReport>=TELEMETRY_IDLE_MS && !sendReport()) retry("TELEMETRY FAILED");
}
