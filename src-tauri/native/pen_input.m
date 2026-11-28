#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import "pen_pressure.h"

// A local event monitor sees only events dispatched to this application.
// The window still receives each original event, including normal clicks.
void atelier_install_pen_input(void *pointer, bool positionOnTablet) {
    WKWebView *view = (__bridge WKWebView *)pointer;
    NSWindow *window = view.window;
    if (!window) return;
    static id monitor;
    if (monitor) [NSEvent removeMonitor:monitor];
    if (positionOnTablet) for (NSScreen *screen in NSScreen.screens) {
        if (@available(macOS 10.15, *)) if ([screen.localizedName isEqualToString:@"FHD"]) {
            NSRect frame = NSInsetRect(screen.visibleFrame, 48, 40);
            [window setFrame:frame display:YES];
            break;
        }
    }
    window.acceptsMouseMovedEvents = YES;
    [window makeKeyAndOrderFront:nil];
    __weak WKWebView *weakView = view;
    NSMutableArray *pending = [NSMutableArray array];
    __block BOOL scheduled = NO;
    __block NSUInteger penButtons = 0;
    void (^enqueue)(NSPoint, BOOL, double, BOOL, NSInteger, NSInteger) =
    ^(NSPoint windowPoint, BOOL contact, double pressure, BOOL tablet, NSInteger raw, NSInteger maximum) {
        WKWebView *web = weakView;
        if (!web || !web.window.isKeyWindow) return;
        NSSize size = web.bounds.size;
        if (size.width <= 0 || size.height <= 0) return;
        NSPoint p = [web convertPoint:windowPoint fromView:nil];
        double y = web.isFlipped ? p.y : size.height - p.y;
        NSPoint tilt = tablet ? atelier_pen_tilt() : NSZeroPoint;
        [pending addObject:@[@(p.x / size.width), @(y / size.height), @(contact), @(pressure),
                             @(tablet), @(raw), @(maximum), @((NSEvent.modifierFlags & NSEventModifierFlagShift) != 0),
                             @(round(tilt.x)), @(round(tilt.y)), @(tablet && atelier_pen_eraser()),
                             @((NSEvent.modifierFlags & NSEventModifierFlagControl) != 0),
                             @((NSEvent.modifierFlags & NSEventModifierFlagOption) != 0), @(penButtons)]];
        if (!scheduled) {
            scheduled = YES;
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                scheduled = NO;
                NSData *data = [NSJSONSerialization dataWithJSONObject:pending options:0 error:nil];
                [pending removeAllObjects];
                if (!data) return;
                NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
                [weakView evaluateJavaScript:[NSString stringWithFormat:@"window.atelierPenBatch?.(%@)", json]
                           completionHandler:nil];
            });
        }
    };
    __block NSTimeInterval lastHID = -1;
    __block double hidForce = 0;
    __block NSInteger hidRaw = 0, hidMax = 0;
    atelier_observe_pressure(^(NSInteger raw, NSInteger minimum, NSInteger maximum) {
        WKWebView *web = weakView;
        if (!web || !web.window.isKeyWindow || !NSApp.isActive) { hidForce = 0; return; }
        lastHID = NSProcessInfo.processInfo.systemUptime;
        double force = (double)(raw - minimum) / (maximum - minimum);
        hidForce = force; hidRaw = raw; hidMax = maximum;
        enqueue(web.window.mouseLocationOutsideOfEventStream, raw > minimum, force, YES, raw, maximum);
    }, ^(NSUInteger mask) {
        penButtons = mask;
        lastHID = NSProcessInfo.processInfo.systemUptime;
        WKWebView *web = weakView;
        if (web && web.window.isKeyWindow && NSApp.isActive)
            enqueue(web.window.mouseLocationOutsideOfEventStream, hidForce > 0, hidForce, YES, hidRaw, hidMax);
    });
    NSEventMask mask = NSEventMaskTabletPoint | NSEventMaskMouseMoved |
        NSEventMaskLeftMouseDragged | NSEventMaskLeftMouseUp | NSEventMaskLeftMouseDown;
    monitor = [NSEvent addLocalMonitorForEventsMatchingMask:mask handler:^NSEvent *(NSEvent *event) {
        WKWebView *web = weakView;
        if (!web || !event.window || event.window != web.window) return event;
        // A single physical sample can also arrive as a zero-pressure AppKit mouse event.
        if (hidForce > 0 || NSProcessInfo.processInfo.systemUptime - lastHID < 0.12) {
            if (hidForce > 0 && (event.type == NSEventTypeMouseMoved ||
                event.type == NSEventTypeLeftMouseDragged || event.type == NSEventTypeTabletPoint))
                enqueue(web.window.mouseLocationOutsideOfEventStream, YES, hidForce, YES, hidRaw, hidMax);
            return event;
        }
        BOOL tablet = event.type == NSEventTypeTabletPoint || event.subtype == NSEventSubtypeTabletPoint;
        BOOL contact = event.type == NSEventTypeLeftMouseDown || event.type == NSEventTypeLeftMouseDragged;
        if (tablet) {
            penButtons = ((event.buttonMask & NSEventButtonMaskPenLowerSide) ? 1 : 0) |
                         ((event.buttonMask & NSEventButtonMaskPenUpperSide) ? 2 : 0);
        }
        double pressure = tablet ? event.pressure : (contact ? 1 : 0);
        if (tablet && event.type != NSEventTypeLeftMouseUp)
            contact |= (event.buttonMask & NSEventButtonMaskPenTip) != 0 || pressure > 0;
        enqueue(event.locationInWindow, contact, pressure, tablet, -1, 0);
        return event;
    }];
}
