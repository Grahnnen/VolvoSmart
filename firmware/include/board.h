#pragma once
// LilyGO T-A7670E R2, ESP32 version. Values copied from LilyGO's utilities.h
// (LilyGo-Modem-Series, block LILYGO_T_A7670). Do not wire anything to these pins.

#define MODEM_BAUDRATE (115200)
#define MODEM_DTR_PIN (25)
#define MODEM_TX_PIN (26)
#define MODEM_RX_PIN (27)
#define BOARD_PWRKEY_PIN (4)    // modem boot pin, follows the start-up sequence
#define BOARD_POWERON_PIN (12)  // HIGH powers the modem (and SD card)
#define MODEM_RING_PIN (33)
#define MODEM_RESET_PIN (5)
#define MODEM_RESET_LEVEL HIGH
#define SerialAT Serial1

#define MODEM_POWERON_PULSE_WIDTH_MS (100)
#define MODEM_POWEROFF_PULSE_WIDTH_MS (3000)

#ifndef TINY_GSM_MODEM_A7670
#define TINY_GSM_MODEM_A7670
#endif
#define TINY_GSM_RX_BUFFER 1024
