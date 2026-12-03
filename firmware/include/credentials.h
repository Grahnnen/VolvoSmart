#pragma once
// Uses secrets.h when it exists, otherwise the example values (enough for the bench program).
#if __has_include("secrets.h")
#include "secrets.h"
#else
#warning "include/secrets.h is missing: using secrets.example.h, MQTT will not connect"
#include "secrets.example.h"
#endif
