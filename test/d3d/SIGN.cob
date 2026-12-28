       IDENTIFICATION DIVISION.
       PROGRAM-ID. SIGN.
      *----------------------------------------------------------------
      * The shape that crashed Chrome's GPU process on Direct3D 11,
      * WARP too, in Night Shift's SHELL: an IF that tests where the
      * letters are, round a CALL of DRAW-TEXT, which tests the same
      * bounds again, in a program that also lights the wall. cobgl
      * drops the tests that the IFs round them settle, so the GPU
      * makes each one once. test/d3d.test.mjs draws it.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 EXIT-WORD            PIC X(4) VALUE "EXIT".
       LOCAL-STORAGE SECTION.
       01 WHICH                PIC S9(9) COMP-5.
       01 U                    COMP-1.
       01 V                    COMP-1.
       01 DX                   COMP-1.
       01 LETTER.
          05 LETTER-X          COMP-1.
          05 LETTER-Y          COMP-1.
       01 INK                  COMP-1.
       01 ALBEDO-R             COMP-1.
       01 ALBEDO-G             COMP-1.
       01 ALBEDO-B             COMP-1.
       01 METALNESS            COMP-1.
       01 ROUGHNESS            COMP-1.
       01 GLOW-B               COMP-1.
       01 SN-X                 COMP-1.
       01 SN-Y                 COMP-1.
       01 SN-Z                 COMP-1.
       01 TE-X                 COMP-1.
       01 TE-Y                 COMP-1.
       01 TE-Z                 COMP-1.
       01 TL-X                 COMP-1.
       01 TL-Y                 COMP-1.
       01 TL-Z                 COMP-1.
       01 HW-X                 COMP-1.
       01 HW-Y                 COMP-1.
       01 HW-Z                 COMP-1.
       01 MAG                  COMP-1.
       01 N-DOT-V              COMP-1.
       01 N-DOT-L              COMP-1.
       01 N-DOT-H              COMP-1.
       01 V-DOT-H              COMP-1.
       01 FR-R                 COMP-1.
       01 SPECULAR             COMP-1.
       01 IN-R                 COMP-1.
       01 SUM-R                COMP-1.
       01 SUM-B                COMP-1.
       01 HEMI-B               COMP-1.
       01 MIX-T                COMP-1.
       01 SHADE-G              COMP-1.
       01 SHADE-B              COMP-1.
       01 LIGHT-NO             PIC S9(9) COMP-5.
       01 STEP-I               PIC S9(9) COMP-5.
       01 STEP-J               PIC S9(9) COMP-5.
       01 NEAR-J               COMP-1.
       01 TUBE-J               COMP-1.
       LINKAGE SECTION.
       01 PIXEL.
          05 PIXEL-X           COMP-1.
          05 PIXEL-Y           COMP-1.
       01 HALL-D               COMP-1.
       01 LIGHTS-ON            COMP-1.
       01 EXPOSURE             COMP-1.
       01 SKY-B                COMP-1.
       01 GROUND-B             COMP-1.
       01 COLOR-OUT.
          05 OUT-R             COMP-1.
          05 OUT-G             COMP-1.
          05 OUT-B             COMP-1.
       PROCEDURE DIVISION USING PIXEL COLOR-OUT.
       MAIN-LINE.
           MOVE 1 TO WHICH
           COMPUTE U = PIXEL-X / 128
           COMPUTE V = 2.3 + PIXEL-Y / 400
           MOVE 0 TO GLOW-B
           IF WHICH = 1
               PERFORM DRESS-THE-EAST-WALL
           END-IF
           PERFORM LIGHT-THE-SURFACE
           MOVE GLOW-B TO OUT-R
           MOVE SHADE-G TO OUT-G
           MOVE SHADE-B TO OUT-B
           GOBACK.

       DRESS-THE-EAST-WALL.
           COMPUTE DX = U - HALL-D / 2
           MOVE 0.16 TO ALBEDO-R ALBEDO-G
           MOVE 0.45 TO ROUGHNESS
           MOVE 0.4 TO METALNESS
           IF DX > 0.3
               MOVE 0.05 TO ALBEDO-G ALBEDO-B
           END-IF
           IF DX < -0.3
               MOVE 0.7 TO ALBEDO-R ALBEDO-G ALBEDO-B
               MOVE 1 TO METALNESS
               MOVE 0.25 TO ROUGHNESS
           END-IF
           MOVE 0.1 TO ALBEDO-R ALBEDO-G ALBEDO-B
           COMPUTE LETTER-X = (DX + 0.17) / 0.085
           COMPUTE LETTER-Y = (V - 2.34) / 0.14
           IF LETTER-X > 0 AND LETTER-X < 4
              AND LETTER-Y > 0 AND LETTER-Y < 1
               CALL "DRAW-TEXT" USING EXIT-WORD LETTER INK
               IF INK = 1
                   MOVE 1.5 TO GLOW-B
               END-IF
           END-IF.

       ADD-THE-LIGHT.
           IF N-DOT-L > 0
               COMPUTE HW-Z = TL-Z + TE-Z
               COMPUTE N-DOT-H = (SN-X * HW-X + SN-Y * HW-Y
                       + SN-Z * HW-Z) / MAG
               COMPUTE V-DOT-H = FUNCTION MAX(V-DOT-H, 0)
               COMPUTE SUM-R = SUM-R + IN-R * N-DOT-L * (FR-R
                       * SPECULAR + (1 - FR-R) * (1 - METALNESS)
                       * ALBEDO-R / 3.14159265358979)
           END-IF.

       LIGHT-THE-SURFACE.
           MOVE 1 TO MAG
           COMPUTE TE-X = TE-X / MAG
           COMPUTE TE-Z = TE-Z / MAG
           COMPUTE N-DOT-V = FUNCTION MAX(N-DOT-V, 0.0001)
           PERFORM VARYING LIGHT-NO FROM 1 BY 1
                   UNTIL LIGHT-NO > LIGHTS-ON
               PERFORM ADD-THE-LIGHT
           END-PERFORM
           PERFORM VARYING STEP-I FROM 0 BY 1 UNTIL STEP-I > 1
               PERFORM VARYING STEP-J FROM 0 BY 1 UNTIL STEP-J > 1
                   COMPUTE TUBE-J = NEAR-J + STEP-J
               END-PERFORM
           END-PERFORM
           COMPUTE HEMI-B = GROUND-B + (SKY-B - GROUND-B) * MIX-T
           COMPUTE SHADE-G = FUNCTION MAX(SHADE-G, 0)
           COMPUTE SHADE-B = (SUM-B + GLOW-B) * EXPOSURE
           COMPUTE SHADE-B = FUNCTION MAX(SHADE-B, 0).
