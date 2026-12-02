// The MULTI-MIX the Demo button talks to: the settings of firmware 0.4.0 at
// their defaults, exactly as the firmware ships them (both returns sum the
// jack and the computer's RTN channel, as 0.3.0 did). app.js answers the
// console's commands from these (DemoLink).
// ?demo=old in the page's URL plays a firmware older than 0.4.0 instead.
export const MULTIMIX_DEMO = {
  version: "0.4.0",
  oldVersion: "0.3.0",
  defaults: { name: "Bread Modular Multi-Mix", pot: "lin", cc: "lin", rtna: "both", rtnb: "both" },
};
