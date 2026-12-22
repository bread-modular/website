# 3D module viewer files

`*.glb` and `posters/` are made from the Bread Modular hardware files
(https://github.com/bread-modular/big-modular) with
`app/modules/viewer/export-assets.mjs`.

The models of the electronic parts come from the KiCad packages3D library
(https://gitlab.com/kicad/libraries/kicad-packages3D): CC-BY-SA 4.0 with the
KiCad design exception. `D_SMA.step` in it is GPL-3.0-or-later. The jack is the
PJ301M-12 model of the hardware repository (MIT). They were simplified and
recoloured for the web.

USB Power 15W: the USB-C socket and the three inductors are look-alikes of the
same or nearly the same size, not the makers' models. The retry button is drawn
after the drawing of its maker (E-Switch TL3340AF160QG). The LED is shown, but
the board files mark it (D10) as not fitted. Multi Mix: the two buttons on the
back of the mixer board are look-alikes too.

MCC: the pots are the simplified RV09 model of the hardware repository, not the
maker's, and the processor has the KiCad UQFN-20 body of the same 3 x 3 mm size.

The front panel in `mcc-v2.glb` is the 3D print, `downloads/mcc/mcc-front-panel.stl`,
in black. `posters/mcc-blank-panel-v2.webp` is a render of the same file.
