#import "pen_pressure.h"
#import "viewsonic_report.h"
#import <IOKit/hid/IOHIDManager.h>
#import <IOKit/hid/IOHIDUsageTables.h>

static NSPoint tilt;
static BOOL eraser;
NSPoint atelier_pen_tilt(void) { return tilt; }
BOOL atelier_pen_eraser(void) { return eraser; }
static IOHIDManagerRef manager;
static AtelierPressureHandler onPressure;
static AtelierSwitchHandler onSwitches;
// The ViewSonic's stylus reports its upright side switches on the Digitizer page.
static BOOL barrel, secondaryTip, eraserSwitch, secondaryBarrel, rawUpper;
static NSUInteger lastButtons;
static const uint32_t secondaryBarrelUsage = 0x5a;
static void publishButtons(void) {
    NSUInteger buttons = (barrel ? 1 : 0) | ((secondaryTip || secondaryBarrel || rawUpper || (eraserSwitch && !eraser)) ? 2 : 0);
    if (buttons != lastButtons) {
        lastButtons = buttons;
        if (onSwitches) onSwitches(buttons);
    }
}

static void receiveReport(void *context, IOReturn result, void *sender, IOHIDReportType type,
                          uint32_t reportID, uint8_t *report, CFIndex length) {
    (void)context; (void)sender;
    bool pressed;
    if (result != kIOReturnSuccess || type != kIOHIDReportTypeInput || length <= 0) return;
    if (atelier_upper_switch(reportID, report, (size_t)length, &pressed) && rawUpper != pressed) {
        rawUpper = pressed;
        publishButtons();
    }
}

static void receivePressure(void *context, IOReturn result, void *sender, IOHIDValueRef value) {
    (void)context;
    (void)sender;
    if (result != kIOReturnSuccess || !onPressure) return;
    IOHIDElementRef element = IOHIDValueGetElement(value);
    NSInteger minimum = IOHIDElementGetLogicalMin(element);
    NSInteger maximum = IOHIDElementGetLogicalMax(element);
    NSInteger raw = IOHIDValueGetIntegerValue(value);
    uint32_t usage = IOHIDElementGetUsage(element);
    if (usage == kHIDUsage_Dig_XTilt || usage == kHIDUsage_Dig_YTilt) {
        if (maximum > minimum) {
            double angle = fmax(-90, fmin(90, (raw - minimum) * 180.0 / (maximum - minimum) - 90));
            if (usage == kHIDUsage_Dig_XTilt) tilt.x = angle;
            else tilt.y = angle;
        }
        return;
    }
    switch (usage) {
        case kHIDUsage_Dig_Invert: eraser = raw != 0; break;
        case kHIDUsage_Dig_BarrelSwitch: barrel = raw != 0; break;
        case kHIDUsage_Dig_SecondaryTipSwitch: secondaryTip = raw != 0; break;
        case kHIDUsage_Dig_Eraser: eraserSwitch = raw != 0; break;
        case 0x5a: secondaryBarrel = raw != 0; break;
        default: break;
    }
    publishButtons();
    if (usage == kHIDUsage_Dig_TipPressure && maximum > minimum && raw >= minimum && raw <= maximum)
        onPressure(raw, minimum, maximum);
}

BOOL atelier_observe_pressure(AtelierPressureHandler handler, AtelierSwitchHandler switches) {
    onSwitches = [switches copy];
    onPressure = [handler copy];
    if (manager) return YES;
    manager = IOHIDManagerCreate(kCFAllocatorDefault, kIOHIDOptionsTypeNone);
    if (!manager) return NO;
    NSDictionary *device = @{@kIOHIDVendorIDKey: @0x0ed1, @kIOHIDProductIDKey: @0x7821};
    NSMutableArray *fields = [NSMutableArray array];
    for (NSNumber *usage in @[@(kHIDUsage_Dig_TipPressure), @(kHIDUsage_Dig_XTilt),
                               @(kHIDUsage_Dig_YTilt), @(kHIDUsage_Dig_Invert), @(kHIDUsage_Dig_BarrelSwitch),
                               @(kHIDUsage_Dig_SecondaryTipSwitch), @(kHIDUsage_Dig_Eraser), @(secondaryBarrelUsage)])
        [fields addObject:@{@kIOHIDElementUsagePageKey: @(kHIDPage_Digitizer),
                            @kIOHIDElementUsageKey: usage}];
    IOHIDManagerSetDeviceMatching(manager, (__bridge CFDictionaryRef)device);
    IOHIDManagerSetInputValueMatchingMultiple(manager, (__bridge CFArrayRef)fields);
    IOHIDManagerRegisterInputReportCallback(manager, receiveReport, NULL);
    IOHIDManagerRegisterInputValueCallback(manager, receivePressure, NULL);
    IOHIDManagerScheduleWithRunLoop(manager, CFRunLoopGetMain(), kCFRunLoopCommonModes);
    if (IOHIDManagerOpen(manager, kIOHIDOptionsTypeNone) == kIOReturnSuccess) return YES;
    IOHIDManagerUnscheduleFromRunLoop(manager, CFRunLoopGetMain(), kCFRunLoopCommonModes);
    CFRelease(manager);
    manager = NULL;
    onPressure = nil;
    return NO;
}
