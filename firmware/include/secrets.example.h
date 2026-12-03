#pragma once
// Copy this file to secrets.h (which git ignores) and fill it in.

#define VEHICLE_ID "v945-001"

// Telia, also for prepaid cards. Turn the SIM PIN off in a phone first.
#define SIM_APN "online.telia.se"

// MQTT broker with TLS, see docs/mqtt-contract.md. The car gets its own user and password,
// allowed to publish only volvosmart/<id>/... and subscribe only volvosmart/<id>/cmd.
#define MQTT_HOST "your-cluster.s1.eu.hivemq.cloud"
#define MQTT_PORT 8883
#define MQTT_USER "car-v945-001"
#define MQTT_PASS "change-me"

// The broker's root CA in PEM form. The modem checks the server against it.
static const char MQTT_CA_PEM[] = R"PEM(-----BEGIN CERTIFICATE-----
paste the root certificate here
-----END CERTIFICATE-----
)PEM";
