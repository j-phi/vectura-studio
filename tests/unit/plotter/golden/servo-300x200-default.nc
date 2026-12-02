; Vectura Studio G-code (file export, nothing was sent to a machine)
; Machine: Servo-Z GRBL, 300 x 200 mm
; Units: mm | Origin: bottom-left (Y increases up the page) | Page: 100 x 100 mm
; Paths: optimised (simplify 0.02 mm) | Order: nearest | Arcs: on (tolerance 0.05 mm) | Crop to page: yes
; Pens: 2 | Paths: 3 | Estimated time: 10 s
; Pen changes pause with M0
G21
G90
G17
M3 S0
G4 P0.15
; --- Pen 1: Black (#000000) | 2 paths ---
G1 X10 Y90 F6000
M3 S1000
G4 P0.15
G1 X60 Y90 F3000
G1 X60 Y60
M3 S0
G4 P0.15
G1 X70 Y50 F6000
M3 S1000
G4 P0.15
G2 X50 Y70 I-20 J0 F3000
M3 S0
G4 P0.15
G1 X0 Y0 F6000
M0 ; Change to pen 2: Red
; --- Pen 2: Red (#ff0000) | 1 paths ---
G1 X5 Y10
M3 S1000
G4 P0.15
G1 X95 Y10 F3000
M3 S0
G4 P0.15
G1 X0 Y0 F6000
