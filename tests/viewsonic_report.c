#include "../src-tauri/native/viewsonic_report.h"
#include <assert.h>

int main(void) {
    bool pressed = false;
    uint8_t report[10] = {1};
    const uint8_t sequence[] = {0x10, 0x30, 0x10, 0x00};
    for (size_t i = 0; i < sizeof(sequence); i++) {
        report[1] = sequence[i];
        assert(atelier_upper_switch(1, report, sizeof(report), &pressed));
        assert(pressed == (i == 1));
        assert(atelier_upper_switch(1, report + 1, sizeof(report) - 1, &pressed));
        assert(pressed == (i == 1));
    }
    assert(!atelier_upper_switch(19, report, sizeof(report), &pressed));
    assert(!atelier_upper_switch(1, report, 1, &pressed));
    return 0;
}
