#ifndef ATELIER_VIEWSONIC_REPORT_H
#define ATELIER_VIEWSONIC_REPORT_H
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// ViewSonic 0ED1:7821 places its upper barrel switch in bit 5 of report 1.
// Its HID descriptor labels that bit as padding, so element callbacks omit it.
static inline bool atelier_upper_switch(uint32_t report_id, const uint8_t *report,
                                        size_t length, bool *pressed) {
    if (report_id != 1 || !report || !pressed || length < 9) return false;
    // The nine-byte payload can be delivered alone or prefixed with the report ID.
    size_t offset = length == 9 ? 0 : 1;
    if (offset && report[0] != report_id) return false;
    *pressed = (report[offset] & 0x20) != 0;
    return true;
}
#endif
