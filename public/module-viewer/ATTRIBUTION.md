# 3D module viewer files

`*.glb` and `posters/` are made from the Bread Modular hardware files
(https://github.com/bread-modular/big-modular) with
`app/modules/viewer/export-assets.mjs`.

The models of the electronic parts come from the KiCad packages3D library
(https://gitlab.com/kicad/libraries/kicad-packages3D): CC-BY-SA 4.0 with the
KiCad design exception. `D_SMA.step` in it is GPL-3.0-or-later. The jack is the
PJ301M-12 model of the hardware repository (MIT). They were simplified and
recoloured for the web.

USB Power 15W: the USB-C socket, the push button and the three inductors are
look-alikes of the same or nearly the same size, not the makers' models. The
same goes for the two buttons on the back of the Multi Mix mixer board.

MCC: the pots are the simplified RV09 model of the hardware repository, not the
maker's, and the processor has the KiCad UQFN-20 body of the same 3 x 3 mm size.

`posters/mcc-blank-panel.webp` is a render of `downloads/mcc/mcc-front-panel.stl`.
Its grey is only for the picture. The blank panel in `mcc.glb` is made from the
same file, and `posters/mcc-blank*.webp` are pictures of the viewer with it.
