// The MULTI-MIX the Demo button talks to: the settings of firmware 0.4.1 at
// their defaults, exactly as the firmware ships them (the returns listen to
// their RTN jacks only, the knobs send an inverse-log CC). app.js answers the
// console's commands from these (DemoLink), and shows them before it connects.
// ?demo=old in the page's URL plays a firmware older than 0.4.0 instead.
export const MULTIMIX_DEMO = {
  version: "0.4.1",
  oldVersion: "0.3.0",
  defaults: { name: "Bread Modular Multi-Mix", pot: "lin", cc: "ilog", rtna: "jack", rtnb: "jack" },
};
