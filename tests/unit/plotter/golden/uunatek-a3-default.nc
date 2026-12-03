; Vectura Studio G-code (file export, nothing was sent to a machine)
; Machine: UUNATEK 3.0 A3
; Units: mm | Origin: top-left (Y increases down the page) | Page: 100 x 100 mm
; Paths: optimised (simplify 0.02 mm) | Order: nearest | Arcs: on (tolerance 0.05 mm) | Crop to page: yes
; Pens: 2 | Paths: 3 | Estimated time: 6 s
; Pen changes pause with M0
G21
G90
G17
G1 Z0 F5000
; --- Pen 1: Black (#000000) | 2 paths ---
G1 X10 Y10 F10000
G1 Z3.5 F5000
G4 P0.05
G1 X60 Y10 F4000
G1 X60 Y40
G1 Z0 F5000
G1 X70 Y50 F10000
G1 Z3.5 F5000
G4 P0.05
G3 X50 Y30 I-20 J0 F4000
G1 Z0 F5000
G1 X0 Y0 F10000
M0 ; Change to pen 2: Red
; --- Pen 2: Red (#ff0000) | 1 paths ---
G1 X5 Y90
G1 Z3.5 F5000
G4 P0.05
G1 X95 Y90 F4000
G1 Z0 F5000
G1 X0 Y0 F10000
