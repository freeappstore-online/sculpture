# Sculpture

A free 3D sculpting studio: https://sculpture.freeappstore.online

Start from a bust, head, hand, figure or abstract form, sculpt it, set its real size, check it for printing, and save STL, 3MF, OBJ or GLB. It also makes measured plans and layer templates for work by hand.

## How it is built

- `web/src/engine`: the sculpting engine, written in plain TypeScript and WebGL 2. Pieces are always closed solids.
- `web/src/lib`: the studio's state, saved works and file delivery.
- `web/src/screens`: the screens.
- `web/scripts/human.mjs`: packs the human base model at build time into `web/public/human.bin`.

## Credits

The figures begin from the MakeHuman core assets by Data Collection AB, Joel Palmius and Jonas Hauquier, released under CC0 1.0. The code is under the MIT License.
