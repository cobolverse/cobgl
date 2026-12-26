       IDENTIFICATION DIVISION.
       PROGRAM-ID. SKY.
      *----------------------------------------------------------------
      * CALLed once for every pixel of a half-size picture called SKY:
      * the dark behind everything, and a faint gas whose colour
      * follows the part of the cobolverse you are in (MOOD in EYE).
      * Each pixel turns its place on the screen back into the
      * direction it looks in, the opposite of what LOOK does.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 GAS                  COMP-1 VALUE 0.075.
          88 GAS-RANGE         VALUE 0 THRU 0.4.
       01 GAS-DRIFT            COMP-1 VALUE 0.012.
          88 GAS-DRIFT-RANGE   VALUE 0 THRU 0.2.
       LOCAL-STORAGE SECTION.
       01 DX                   COMP-1.
       01 DY                   COMP-1.
       01 DZ                   COMP-1.
       01 T                    COMP-1.
       01 LEN                  COMP-1.
       01 F1                   COMP-1.
       01 F2                   COMP-1.
       01 F3                   COMP-1.
       01 BAND                 COMP-1.
       01 W                    COMP-1.
       LINKAGE SECTION.
       COPY EYE.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING EYE PIXEL COLOR-OUT.
       MAIN-LINE.
           PERFORM WHICH-WAY
           PERFORM THE-GAS
           GOBACK.

       WHICH-WAY.
           COMPUTE DX = (PIXEL-X / SCREEN-W * 2 - 1)
                      * SCREEN-W / SCREEN-H / EYE-LENS
           COMPUTE DY = (PIXEL-Y / SCREEN-H * 2 - 1) / EYE-LENS
           MOVE 1 TO DZ
      *    Undo LOOK's turns, last first.
           COMPUTE T = DX * FUNCTION COS(EYE-ROLL)
                     - DY * FUNCTION SIN(EYE-ROLL)
           COMPUTE DY = DY * FUNCTION COS(EYE-ROLL)
                      + DX * FUNCTION SIN(EYE-ROLL)
           MOVE T TO DX
           COMPUTE T = DY * FUNCTION COS(EYE-PITCH)
                     + DZ * FUNCTION SIN(EYE-PITCH)
           COMPUTE DZ = DZ * FUNCTION COS(EYE-PITCH)
                      - DY * FUNCTION SIN(EYE-PITCH)
           MOVE T TO DY
           COMPUTE T = DX * FUNCTION COS(EYE-YAW)
                     + DZ * FUNCTION SIN(EYE-YAW)
           COMPUTE DZ = DZ * FUNCTION COS(EYE-YAW)
                      - DX * FUNCTION SIN(EYE-YAW)
           MOVE T TO DX
           COMPUTE LEN = FUNCTION SQRT(DX * DX + DY * DY + DZ * DZ)
           COMPUTE DX = DX / LEN
           COMPUTE DY = DY / LEN
           COMPUTE DZ = DZ / LEN.

       THE-GAS.
      *    Three slow waves folded into each other look like gas.
           COMPUTE T = CLOCK * GAS-DRIFT
           COMPUTE F1 = 0.5 + 0.5 * FUNCTION SIN(DX * 3.1 + T
                   + 1.7 * FUNCTION SIN(DY * 2.3 + DZ * 1.1 - T))
           COMPUTE F2 = 0.5 + 0.5 * FUNCTION SIN(DY * 4.7 - T
                   - 2.1 * FUNCTION SIN(DZ * 3.3 + DX * 0.7 + T))
           COMPUTE F3 = 0.5 + 0.5 * FUNCTION SIN(DZ * 5.3 + T * 0.5
                   + 1.3 * FUNCTION SIN(DX * 4.1 - DY * 2.9))
           COMPUTE W = FUNCTION MAX(0.000001, F1 * F2) ** 2.2
                     + 0.45 * (F2 * F3) ** 3
      *    The disc of the cobolverse glows faintly along its plane.
           COMPUTE BAND = FUNCTION EXP(0 - (DY * 4.5) ** 2)
           COMPUTE OUT-R = 0.004 + GAS * (W * (0.35 + MOOD-R * 0.9)
                         + BAND * 0.10) + 0.010 * F3
           COMPUTE OUT-G = 0.006 + GAS * (W * (0.20 + MOOD-G * 0.8)
                         + BAND * 0.09) + 0.006 * F1
           COMPUTE OUT-B = 0.018 + GAS * (W * (0.55 + MOOD-B * 0.9)
                         + BAND * 0.13) + 0.020 * F2
           COMPUTE OUT-R = OUT-R * DAWN
           COMPUTE OUT-G = OUT-G * DAWN
           COMPUTE OUT-B = OUT-B * DAWN.
