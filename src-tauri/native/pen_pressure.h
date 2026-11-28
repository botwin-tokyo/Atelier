#import <Foundation/Foundation.h>

/// Observe tip pressure on the connected ViewSonic, sharing access with its driver.
/// Delivered on the main run loop. A zero reading represents a lifted nib.
typedef void (^AtelierPressureHandler)(NSInteger value, NSInteger minimum, NSInteger maximum);
typedef void (^AtelierSwitchHandler)(NSUInteger buttons);
BOOL atelier_observe_pressure(AtelierPressureHandler handler, AtelierSwitchHandler switches);

NSPoint atelier_pen_tilt(void);
BOOL atelier_pen_eraser(void);
