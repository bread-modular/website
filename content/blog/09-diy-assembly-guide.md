---
title: How to Build Our Eurorack Modules Yourself
date: 2026-12-24
author: Arunoda Susiripala
summary: A step-by-step guide to ordering assembled PCBs from JLCPCB, sourcing the through-hole parts, soldering, flashing firmware, and powering up USB Power 15W, Multi Mix, and MCC.
image: /module-viewer/posters/multi-mix-og.jpg
---

All of our Eurorack modules are open source under the MIT license. If you enjoy building your own gear, or want to modify a design, you can download every file for [USB Power 15W](/modules/usb-power-15w), [Multi Mix](/modules/multi-mix), and [MCC](/modules/mcc) and put them together yourself.

We design our boards so that all of the tiny surface-mount (SMT) parts—fine-pitch ICs and small resistors and capacitors down to 0402 and 0603—are assembled at the factory. That leaves only the through-hole connectors, pots, jacks, switches, and panel hardware for you to solder by hand.

If you want a quick visual overview of the whole process before diving in, watch this walkthrough video first. It was recorded for our older Bread Modular Original modules, so the exact boards look different, but the JLCPCB ordering and hand-assembly workflow is the same:

[embed]https://youtu.be/eTam3B5scmY?si=ZGISzVkrwPdkIygi[/embed]

Here is the step-by-step guide for building our new Eurorack modules.

## 1. Download the Free Design Files

Start on the module page for the board you want to build and scroll down to the **Download the files** section:

* [USB Power 15W downloads](/modules/usb-power-15w#downloads)
* [Multi Mix downloads](/modules/multi-mix#downloads)
* [MCC downloads](/modules/mcc#downloads)

Each module page gives you:

* **Gerbers and BOM (`*-fab.zip`)** — Everything JLCPCB needs to fabricate and assemble the board: Gerber zip(s), panel Gerbers, BOM CSV(s), component position CSV(s), a `LICENSE`, and a `README.txt` with the exact PCB specs and hand-solder notes.
* **KiCad source (`*-kicad.zip`)** — Editable KiCad 10 schematics, boards, front panel project, and libraries if you want to inspect or modify the design.
* **Schematic PDF(s)** — Handy to keep open while troubleshooting or checking pinouts.
* **Panel CAD (`*-panel-cad.zip` and individual STL/STEP/FCStd files)** — If you want to 3D-print the front panel (or the L-brackets for USB Power 15W).
* **Firmware link** — For [Multi Mix](https://github.com/bread-modular/big-modular/tree/main/modules/multi-mix/firmware) and [MCC](https://github.com/bread-modular/big-modular/tree/main/modules/mcc/firmware) on GitHub (USB Power 15W does not need firmware).

Unzip the `*-fab.zip` archive and read its `README.txt` first. It lists the exact board dimensions, layer count, stackup, which side gets SMT assembly, and any parts that stay empty.

## 2. Order the PCBs and SMT Assembly from JLCPCB

We prepare our fab zips in JLCPCB format. Every module has at least one assembled PCB and one front panel. Note that **Multi Mix has two separate PCBs** inside `multi-mix-fab.zip`—the main carrier board (`multi-mix-gerbers.zip`) and the smaller MCU board (`multi-mix-mcu-gerbers.zip`)—and you order each board with its own BOM and positions file.

### 2.1 Upload the board Gerber zip

Go to [JLCPCB](https://jlcpcb.com) and upload the inner board Gerber zip from your extracted fab folder (do not upload the outer `*-fab.zip` directly):

* **USB Power 15W:** `usb-power-gerbers.zip`
* **Multi Mix:** `multi-mix-gerbers.zip` (carrier) and `multi-mix-mcu-gerbers.zip` (MCU board)
* **MCC:** `mcc-gerbers.zip`

![Uploading a module Gerber zip on the JLCPCB order page](/images/blog/diy-assembly/jlcpcb-01-upload-gerbers.png)

*Upload the inner board Gerber zip (not the outer fab zip) so JLCPCB detects the board outline and dimensions.*

### 2.2 Check the PCB options

Match the PCB settings to the `README.txt` inside your module's fab zip:

* **USB Power 15W:** 4 layers, 1.6 mm thickness, stackup `JLC04161H-7628`, HASL, tented vias.
* **Multi Mix (carrier & MCU board):** 4 layers, 1.6 mm thickness, stackup `JLC04161H-7628`, HASL (carrier smallest hole 0.2 mm; MCU board uses 90 ohm differential USB routing on the same stackup).
* **MCC:** 2 layers, 1.6 mm thickness, 1 oz copper, HASL.

![Selecting PCB layer count, thickness, and stackup options on JLCPCB](/images/blog/diy-assembly/jlcpcb-02-pcb-settings.png)

*Set the layer count, 1.6 mm thickness, and stackup from the module's README.txt before turning on assembly.*

### 2.3 Enable PCB Assembly (SMT) and choose the correct side

Turn on **PCB Assembly** so JLCPCB places and solders the fine-pitch ICs and 0402/0603 surface-mount parts for you. Pay close attention to the assembly side—it is **not** the same on every board:

* **USB Power 15W:** Assemble the **Top (Front)** side.
* **Multi Mix carrier:** Assemble the **Bottom** side.
* **Multi Mix MCU board:** Assemble the **Top** side.
* **MCC:** Assemble the **Bottom** side.

![Enabling PCB Assembly and choosing Top or Bottom side on JLCPCB](/images/blog/diy-assembly/jlcpcb-03-smt-assembly.png)

*Enable PCB Assembly and double-check whether your board assembles on the Top or Bottom side.*

### 2.4 Upload the BOM and positions (CPL) files

On the next step, upload the matching BOM and component positions CSV files from your fab folder:

* **USB Power 15W:** `usb-power-bom.csv` and `usb-power-positions.csv`
* **Multi Mix carrier:** `multi-mix-carrier-bom.csv` and `multi-mix-carrier-positions.csv`
* **Multi Mix MCU board:** `multi-mix-mcu-bom.csv` and `multi-mix-mcu-positions.csv`
* **MCC:** `mcc-bom.csv` and `mcc-positions.csv`

![Uploading the BOM CSV and positions CSV on JLCPCB](/images/blog/diy-assembly/jlcpcb-04-bom-cpl-upload.png)

*Upload the matching BOM and positions CSV files for the board you are ordering.*

### 2.5 Review the parts list and placement preview

Before adding the board to your cart, review both the BOM match table and the placement preview carefully:

* Check that every part matched its LCSC part number and is in stock. If a resistor or capacitor is out of stock, pick an equivalent part with the same value, tolerance, voltage rating, and footprint. For Multi Mix, do **not** substitute `U2` (`TPS562208`) with a `TPS562201`—the `TPS562208` is used specifically so the switching regulator does not pulse-skip into the audio band.
* Inspect the component placement preview for pin-1 orientation on ICs, diode polarity, and USB-C connector alignment.
* On **USB Power 15W**, `D10`, `C62`, and `C93` are intentionally left unpopulated (DNP)—they are not in the BOM and should stay empty.

![Checking component rotations, polarity, and stock in the JLCPCB placement preview](/images/blog/diy-assembly/jlcpcb-05-component-placement.png)

*Verify part rotations, polarity marks, and stock status in the placement preview before checking out.*

### 2.6 Order (or 3D print) the front panel

You have two options for the front panel:

* **Order a PCB front panel from JLCPCB:** Upload `*-panel-gerbers.zip` as a separate PCB order with **PCB Assembly turned off**. Use 1.6 mm thickness, black solder mask, and white silkscreen. On **Multi Mix**, FR4 with ENIG finish gives gold panel graphics, while 1-layer aluminium with HASL gives silver graphics.
* **3D-print the front panel:** Download the `.stl` from the module page. The printed panels have no silkscreen labels (which is great if you want to label knobs yourself, as we do on MCC). For **USB Power 15W**, keep the printed panel at **1.6 mm** thickness so the USB-C recess and retry button depth line up properly, and remember you also need to print two of `usb-power-bracket.stl`.

![Ordering a front panel PCB from JLCPCB with black solder mask and no assembly](/images/blog/diy-assembly/jlcpcb-06-panel-order.png)

*Order the front panel as a separate bare PCB with black solder mask, white silkscreen, and PCB Assembly turned off.*

## 3. Source the Through-Hole and Mechanical Parts

JLCPCB handles the SMT components, so you only need to buy the through-hole controls, jacks, headers, and mounting hardware. Most builders get these from **Thonk UK** (fast, synth-focused) or **AliExpress** (cheaper in bulk).

> Note for Bread Modular Original builders: our older 3.3V modules used stereo `PJ366ST` jacks. Our Eurorack modules use standard mono `PJ301M-12` (Thonkiconn) 3.5 mm jacks instead. You can also browse our older [common parts guide](/docs/technical-details/common-parts) for general soldering and sourcing tips.

### Where to buy common Eurorack parts

* **3.5 mm mono jacks (`PJ301M-12` / Thonkiconn):** [Thonk UK](https://www.thonk.co.uk/shop/thonkiconn/) or [AliExpress](https://www.aliexpress.com/w/wholesale-PJ301M-12.html)
* **50k linear vertical pots (`RV09` / B50K):** Song Huei pots at [Thonk UK](https://www.thonk.co.uk/shop/ttpots/) or standard RV09 pots on [AliExpress](https://www.aliexpress.com/w/wholesale-Rv09.html?osf=direct)
* **Knobs for RV09 pots:** Tall Trimmer Toppers at [Thonk UK](https://www.thonk.co.uk/shop/tall-trimmer-toppers/)
* **2.54 mm male pin headers (1×40 breakaway strips, 2×5 headers, shrouded box headers):** [Breakaway 1×40 strips on AliExpress](https://www.aliexpress.com/item/1005003642908658.html), [2×5 pin headers](https://www.aliexpress.com/w/wholesale-2x5-pin-header-2.54mm.html), [2×5 box headers](https://www.aliexpress.com/w/wholesale-2x5-pin-box-header-2.54mm.html), and [2×8 box headers](https://www.aliexpress.com/w/wholesale-2x8-pin-box-header-2.54mm.html)
* **Tactile switches, 3 mm LEDs, and M3 hardware:** Widely available on AliExpress and any local electronics shop—[6×6×7 mm tact switches](https://www.aliexpress.com/w/wholesale-6x6x7mm-tactile-switch.html), [3 mm LEDs](https://www.aliexpress.com/w/wholesale-3mm-led-diode.html), [M3×10 mm female standoffs](https://www.aliexpress.com/w/wholesale-M3x10-female-standoff.html), and M3 screws and hex nuts.

### Parts you need per module

Every module page has the full breakdown with quantities and supplier links:

* **[USB Power 15W parts list](/modules/usb-power-15w#diy-parts):** 1× 2×8 shrouded box header (`J7`), 2× 3D-printed L-brackets, 2× M3×8 pan/button-head screws, 2× M3×8 flat-head countersunk screws, and 4× plain M3 hex nuts.
* **[Multi Mix parts list](/modules/multi-mix#diy-parts):** 12× `PJ301M-12` jacks, 15× `RV09` 50k linear pots, 15× knobs, 2× 1×12 pin header strips (`J12`/`J13`), 2× 2×5 male pin headers (`J8`, `J7`), 1× 2×5 shrouded box header (`J6`), 1× 1×4 pin header (`J15`, optional), 3× M3×10 mm standoffs, and 6× M3 screws.
* **[MCC parts list](/modules/mcc#diy-parts):** 6× `PJ301M-12` jacks, 4× `RV09` 50k linear pots, 4× knobs, 1× 6×6×7 mm tact switch (`SW1`), 3× 3 mm LEDs (`D4`–`D6`), 1× 2×5 male pin header (`J3`), and 1× 1×2 pin header (`J4`).

## 4. Assemble and Hand-Solder

Once your JLCPCB boards and through-hole parts arrive, grab a soldering iron, lead-free or leaded solder, flush cutters, and a multimeter.

### 4.1 Solder back-side headers and jumpers first

Start with the connectors on the rear of the PCB while the board still sits flat on your desk:

* **USB Power 15W:** Solder the 2×8 shrouded box header (`J7`) on the board, making sure the notch matches the silkscreen outline. Leave `D10`, `C62`, and `C93` empty.
* **Multi Mix:** Solder the Eurorack power header (`J8`, 2×5 unshrouded), `CLK IN` (`J7`, 2×5 unshrouded), `CLK OUT` (`J6`, 2×5 shrouded box header—match the notch), and optionally `J15` (1×4 SWD) on the back of the carrier board.
* **MCC:** Solder the 2×5 Eurorack power header (`J3`) and the 1×2 UPDI header (`J4`) on the back of the board.
* **MCC required step — bridge `JP1` and `JP2`:** On the back of MCC, the two 3-pad solder jumpers `JP1` and `JP2` ship **open**. Bridge the **`P` (protected)** side (pads 1–2) on **both** `JP1` and `JP2` with a small blob of solder. Never bridge all three pads together, and do not leave them open—MIDI does nothing until both jumpers are bridged.

### 4.2 Join the Multi Mix carrier and MCU board

Multi Mix stacks a small MCU daughterboard on top of the main carrier board:

1. Insert the two 1×12 male pin strips into `J12` and `J13` on the carrier board with the **plastic spacer on the front (top) side** of the carrier. Solder them from the back so the strips sit straight and perpendicular.
2. Slide the MCU board (`J112` and `J113`) onto the exposed pins, with the vertical USB-C port facing up toward the front panel.
3. Dry-fit the front panel over the board (using the M3×10 mm standoffs as a spacer guide) to verify the USB-C port lines up cleanly with its panel cutout before soldering all 24 pins of the MCU board.

### 4.3 Fit the front-panel parts before soldering

This is the golden rule of Eurorack DIY: **never solder jacks, pots, LEDs, or switches before fitting the front panel.**

1. Place all `PJ301M-12` jacks, `RV09` pots, the `SW1` tact switch (MCC), and the 3 mm LEDs (`D4`–`D6` on MCC—match the flat cathode side to the silkscreen) into the front of the PCB **without soldering them**.
2. Carefully lower the front panel over the shafts, jacks, and LEDs.
3. Hand-tighten the jack nuts (and install the three M3×10 mm standoffs and screws on Multi Mix) so the panel holds every component straight and at the exact right height.
4. Flip the assembly over and solder all jack, pot, switch, and LED leads. Trim any long LED legs with flush cutters.

### 4.4 Finish the mechanical assembly

* **Knobs:** Push the knobs onto the `RV09` pot shafts and check that each pointer lines up smoothly across its full travel.
* **USB Power 15W brackets:** Print two of `usb-power-bracket.stl`. Measure the printed bracket web before installing—it must be **2.40 mm or less** so it clears inductor `L1` on the board. Fasten the brackets to the panel with two M3×8 pan/button-head screws and plain M3 hex nuts, and fasten the board to the brackets with two M3×8 flat-head countersunk screws and plain M3 hex nuts (no washers).
* **MCC button cap:** If you are using the 3D-printed front panel, print the matching button cap from `mechanical/button-cap` in the [GitHub repository](https://github.com/bread-modular/big-modular/tree/main/modules/mcc) so `SW1` sits cleanly through the panel.

## 5. Flash the Firmware

* **USB Power 15W:** No firmware is needed—skip straight to testing.
* **Multi Mix:** The `CH32V307` MCU arrives blank from JLCPCB. Connect Multi Mix to your Eurorack power supply (the front USB-C port is data-only and does **not** power the board), plug USB-C into your computer, then **hold `BOOT` and press `RESET`** on the back of the carrier board to enter the CH32V307 ROM bootloader. Follow the build and flashing steps (`wchisp` or `WCHISPTool`) in the [Multi Mix firmware folder on GitHub](https://github.com/bread-modular/big-modular/tree/main/modules/multi-mix/firmware). Once flashed, you can tweak device name, pot laws, and return routing anytime on the [Multi Mix settings page](/firmwares/multi-mix).
* **MCC:** The `ATtiny1616` MCU also arrives blank. Power the module from your Eurorack bus and connect a UPDI programmer to the 2-pin `J4` header on the back (pin 1 = `UPDI`, pin 2 = `GND`). Use our [Programming Digital Modules guide](/docs/technical-details/programming-digital-modules) to set up PlatformIO and a UPDI programmer, and grab the MCC source code from the [MCC firmware folder on GitHub](https://github.com/bread-modular/big-modular/tree/main/modules/mcc/firmware).

## 6. First Power-Up and Testing

Before connecting power for the first time, inspect every solder joint under good light and check for shorts between `+12 V`, `-12 V`, and `GND` on the power header with a multimeter in continuity mode.

* **Check the red stripe (`-12 V`):** Both **MCC (`J3`)** and **Multi Mix (`J8`)** use unshrouded 2×5 power headers with no plastic key. Always align the red stripe on your Eurorack ribbon cable with the **`-12V`** mark on the PCB.
* **USB Power 15W checks:** Plug it into a **USB-C PD charger that supports 9 V** (plain 5 V chargers will not work). **Never** connect USB Power 15W to a case that already has another power supply connected. Before plugging any modules into `J7`, measure the `+12 V`, `-12 V`, and `+5 V` rails with a multimeter to confirm all three voltages look right.
* **MCC checks:** Power it up and press the `BANK` button—the three LEDs should step through banks A, B, and C. Patch `MIDI OUT` into Multi Mix (or another Bread Modular MIDI input) and turn a knob; if nothing sends, power down and verify that `JP1` and `JP2` on the back are bridged on their `P` side.
* **Multi Mix checks:** Power it from your rack, plug USB-C into your computer, and confirm it enumerates as a 6-in / 4-out 48 kHz 24-bit USB audio interface plus USB-MIDI device. Open the [Multi Mix settings page](/firmwares/multi-mix) in a Web Serial-capable browser to verify communication and knob tracking, then patch an audio source into channels 1–4 and check `MAIN`, `SEND A`, and `SEND B`.

If you run into trouble during a build or spot anything in the manufacturing files we should improve, send us a note at [hello@breadmodular.com](mailto:hello@breadmodular.com).

Happy building.

Arunoda from Bread Modular
