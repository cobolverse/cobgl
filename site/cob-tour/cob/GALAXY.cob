       IDENTIFICATION DIVISION.
       PROGRAM-ID. GALAXY.
      *----------------------------------------------------------------
      * Where everything in the tour is. Run in JavaScript once for
      * every project as the page loads: each part of the tour is a
      * cluster that sits on one of the arms DUST draws, further out
      * the later it comes, and its projects sit round it the way the
      * seeds of a sunflower do. The home page is the bright middle.
      *
      * It also says where to look from when you visit: from outside,
      * looking in, so the bright middle is behind what you came for.
      *----------------------------------------------------------------
       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01 ARMS                 COMP-1 VALUE 4.
       01 WINDING              COMP-1 VALUE 2.1.
       LOCAL-STORAGE SECTION.
       01 R                    COMP-1.
       01 A                    COMP-1.
       01 J                    COMP-1.
       01 RR                   COMP-1.
       01 CX                   COMP-1.
       01 CZ                   COMP-1.
       01 Y-IN                 COMP-1.
       01 X-IN                 COMP-1.
       01 ANGLE                COMP-1.
       LINKAGE SECTION.
       01 ASK.
          05 GROUP-K           COMP-1.
          05 MEMBER-M          COMP-1.
          05 WITH-HUB          COMP-1.
       01 ANSWER.
          05 AT-X              COMP-1.
          05 AT-Y              COMP-1.
          05 AT-Z              COMP-1.
          05 VIEW-YAW          COMP-1.
          05 VIEW-PITCH        COMP-1.
          05 VIEW-DIST         COMP-1.
       PROCEDURE DIVISION USING ASK ANSWER.
       MAIN-LINE.
           IF GROUP-K = 0
               PERFORM THE-MIDDLE
               GOBACK
           END-IF
           COMPUTE R = 22 + (GROUP-K - 1) * 11.5
           COMPUTE A = FUNCTION MOD(GROUP-K, ARMS) * 6.2831853 / ARMS
                     + FUNCTION LOG(R / 7) * WINDING
           COMPUTE CX = R * FUNCTION COS(A)
           COMPUTE CZ = R * FUNCTION SIN(A)
           IF MEMBER-M < 0
               PERFORM THE-CLUSTER
           ELSE
               PERFORM ONE-PROJECT
           END-IF
           GOBACK.

       THE-MIDDLE.
           MOVE 0 TO AT-X
           MOVE 1.5 TO AT-Y
           MOVE 0 TO AT-Z
           MOVE 0.7 TO VIEW-YAW
           MOVE -0.42 TO VIEW-PITCH
           MOVE 26 TO VIEW-DIST.

       THE-CLUSTER.
           MOVE CX TO AT-X
           MOVE 1.2 TO AT-Y
           MOVE CZ TO AT-Z
           PERFORM LOOK-IN
           COMPUTE VIEW-YAW = ANGLE + 0.38
           MOVE -0.78 TO VIEW-PITCH
           MOVE 40 TO VIEW-DIST.

       ONE-PROJECT.
      *    The hub, if the cluster has one, sits in the middle; the
      *    rest go round it, each a golden angle on from the last.
           IF WITH-HUB > 0 AND MEMBER-M = 0
               MOVE CX TO AT-X
               MOVE 1.8 TO AT-Y
               MOVE CZ TO AT-Z
               MOVE 0 TO J
           ELSE
               COMPUTE J = MEMBER-M + 1 - WITH-HUB
               COMPUTE RR = 3.3 * FUNCTION SQRT(J) + 3.2
               COMPUTE A = J * 2.39996 + GROUP-K * 1.3
               COMPUTE AT-X = CX + RR * FUNCTION COS(A)
               COMPUTE AT-Z = CZ + RR * FUNCTION SIN(A)
               COMPUTE AT-Y = 1.2 + 0.9 * FUNCTION SIN(A * 1.7
                            + GROUP-K)
           END-IF
           PERFORM LOOK-IN
           COMPUTE VIEW-YAW = ANGLE + 0.24 * FUNCTION SIN(J * 1.9 + 1)
           COMPUTE VIEW-PITCH = -0.25 - 0.07 * FUNCTION COS(J * 1.3)
           MOVE 8.5 TO VIEW-DIST.

       LOOK-IN.
      *    The way that looks from AT towards the middle: the yaw
      *    whose sine is -X and whose cosine is -Z, from ATAN alone.
           COMPUTE Y-IN = 0 - AT-X
           COMPUTE X-IN = 0 - AT-Z
           IF FUNCTION ABS(X-IN) < 0.000001
               MOVE 0.000001 TO X-IN
           END-IF
           COMPUTE ANGLE = FUNCTION ATAN(Y-IN / X-IN)
           IF X-IN < 0
               IF Y-IN >= 0
                   COMPUTE ANGLE = ANGLE + 3.14159265
               ELSE
                   COMPUTE ANGLE = ANGLE - 3.14159265
               END-IF
           END-IF.
