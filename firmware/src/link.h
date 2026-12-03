#pragma once
#include <Arduino.h>

// Modem and MQTT. Only link.cpp includes TinyGSM, so the rest of the code sees plain functions.

void modemReleaseSleepHold();  // first thing after a deep sleep wake
bool modemPowerOn();           // supply, reset, PWRKEY, wait for AT. About 5 to 15 s.
bool modemWaitNetwork(uint32_t timeoutMs);  // SIM ready, registered, data on
void modemPowerOff(bool forSleep);  // AT+CPOF and cut the supply; forSleep also holds RESET
int modemSignalDbm();          // INT16_MIN when unknown
uint32_t modemUnixTime();      // UTC from the network clock, 0 when not known
String modemInfo();            // ATI text, for the bench program

typedef void (*MessageHandler)(const char* topic, const uint8_t* payload, uint32_t length);

// TLS with the CA from secrets.h. The will is sent by the broker if the car drops.
bool mqttConnect(const char* clientId, const char* willTopic, const char* willMessage,
                 MessageHandler onMessage);
bool mqttConnected();
bool mqttPublish(const char* topic, const char* payload, bool retain);
bool mqttSubscribe(const char* topic);
void mqttPoll(uint32_t waitMs);  // reads incoming messages, calls the handler
void mqttDisconnect();
