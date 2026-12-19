       IDENTIFICATION DIVISION.
       PROGRAM-ID. PLASMA.
       ENVIRONMENT DIVISION.
       CONFIGURATION SECTION.
       OBJECT-COMPUTER. YOUR-GPU.
      *----------------------------------------------------------------
      * Three waves and a ripple. CALLed once for every pixel.
      *----------------------------------------------------------------
       DATA DIVISION.
       LOCAL-STORAGE SECTION.
       01 U                    COMP-1.
       01 V                    COMP-1.
       01 WAVE                 COMP-1.

       LINKAGE SECTION.
      * The program only reads these, so they are uniforms.
       01 FRAME.
          05 SCREEN-W          COMP-1.
          05 SCREEN-H          COMP-1.
          05 CLOCK             COMP-1.
      * The name PIXEL makes this the fragment coordinate.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
      * The program writes to these, so they are the colour.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.

       PROCEDURE DIVISION USING FRAME PIXEL COLOR-OUT.
       MAIN-LINE.
           COMPUTE U = (2 * PIXEL-X - SCREEN-W) / SCREEN-H * 3
           COMPUTE V = (2 * PIXEL-Y - SCREEN-H) / SCREEN-H * 3
           PERFORM MAKE-WAVES
           COMPUTE OUT-R = 0.5 + 0.5 * FUNCTION SIN(WAVE * 1.6)
           COMPUTE OUT-G = 0.5 + 0.5 * FUNCTION SIN(WAVE * 1.6 + 1.1)
           COMPUTE OUT-B = 0.5 + 0.5 * FUNCTION SIN(WAVE * 1.6 + 2.4)
           GOBACK.

       MAKE-WAVES.
           COMPUTE WAVE = FUNCTION SIN(U + CLOCK)
                        + FUNCTION SIN((V + CLOCK) * 0.7)
                        + FUNCTION SIN((U + V) * 0.6 - CLOCK)
                        + FUNCTION SIN(2 * FUNCTION SQRT(
                              U ** 2 + V ** 2 + 1) - CLOCK * 1.3).
