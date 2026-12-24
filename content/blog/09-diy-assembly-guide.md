---
title: How to Build Our Eurorack Modules Yourself
date: 2026-12-24
author: Arunoda Susiripala
summary: A quick guide to ordering assembled PCBs from JLCPCB, soldering the through-hole parts, and flashing firmware for our open-source Eurorack modules.
image: /module-viewer/posters/mcc-v2-og.jpg
---

All of our [Eurorack modules](/modules) are open source under the MIT license. This includes schematics, PCBs, firmware, and even part sourcing details. That means you can easily build them yourself, or extend or borrow our ideas as needed.

All of our modules are designed with SMT components, so it's a bit hard to solder them by hand. So, I would suggest using a service like [JLCPCB](https://jlcpcb.com). Here's a walkthrough video on using JLCPCB for our [original modules](/original), but the same workflow applies to Eurorack modules as well.

[embed]https://youtu.be/eTam3B5scmY?si=ZGISzVkrwPdkIygi[/embed]

For the rest of the guide, we'll use the [MCC](/modules/mcc) module as an example. For your case, it can be any module. Some of our modules contain more than one PCB, so you may have to repeat this workflow for each of those.

## 1. Download the Files

Go to the module page—in this case, the [MCC module](/modules/mcc). You'll find the fab zip (`*-fab.zip`) file in the files section. Download it.

Unzip `mcc-fab.zip` and read `README.txt` first. It lists the exact PCB specs, which side gets SMT assembly, and any build notes you shouldn't miss.

## 2. Order PCBs from JLCPCB

Our fab zips are made to use with [JLCPCB](https://jlcpcb.com), so we use them. But it should be a similar workflow for other providers as well.

* Upload the inner Gerber zip (`mcc-gerbers.zip`, not the outer `*-fab.zip`).
* Match the board options to `README.txt` (for MCC: 2 layers, 1.6 mm, 1 oz, HASL).
* Turn on **PCB Assembly**, pick the assembly side listed in `README.txt` (Bottom for MCC), and upload `mcc-bom.csv` and `mcc-positions.csv`.
* Check stock and part rotations in the placement preview before checking out.

You can order the front panel as a PCB too. In this case, you have the option to use Aluminum for the base board and use gold (ENIG) for the PCB design traces. If not, you can download the CAD file for the panel and 3D print it. Then use markers to label knobs, pots, and jacks. It could be fun.

## 3. Source the Through-Hole Parts

Each module page has a **Parts to source yourself** list with exact quantities and links to Thonk UK and AliExpress. Most modules use standard mono `PJ301M-12` (Thonkiconn) jacks, `RV09` 50k linear pots, knobs, and 2.54 mm pin headers.

## 4. Solder and Assemble

Start with the back-side headers while the PCB sits flat (`J3` power and `J4` UPDI on MCC), and check `README.txt` for any jumpers.

> On MCC, you need to bridge solder jumpers `JP1` and `JP2` on their `P` side or MIDI won't work.

Then fit the front-panel parts:

1. Place all jacks, pots, switches, and LEDs into the PCB **without soldering them**.
2. Fit the front panel over them and tighten the jack nuts (and any standoffs) so everything lines up straight.
3. Flip the board over, solder every lead, and pop the knobs on.

> Try to solder jacks or pots with the front panel fitted—otherwise the shafts may not line up with the holes.

## 5. Flash Firmware and Power Up

Modules with a microcontroller arrive blank from JLCPCB. Check the firmware link on the module page for the code and flashing instructions. On MCC, power it from your rack, connect a UPDI programmer to `J4`, and follow our [Programming Digital Modules guide](/docs/technical-details/programming-digital-modules).

Before powering up for the first time, check for shorts on the power header with a multimeter, and always line up the red stripe on your Eurorack ribbon cable with the **`-12V`** mark on the PCB.

[Browse all Eurorack modules →](/modules)

Happy building.
