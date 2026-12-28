# District routing

[SwarmRoutes](../../web/src/swarmRoutes.ts) translates a perceived target, motion estimate and two policy outputs into a direction. The shared graph contains 32 corners around the eight district obstacles. Its edges keep 69 cm clear of walls. Every quarter second it reprices those edges from a smoothed 2.5 m occupancy grid, excluding walkers on the floor. It shares these costs across destinations. Each query joins the graph using the walker's own clearance at departure and arrival.

A positive flank requests the left side of observed travel. At low speeds that direction blends towards the walker's approach. Lead predicts up to seven seconds of motion, capped at ten metres. Sideways displacement tops out at twelve metres. Both offsets taper from full influence at 15 m to zero within 2 m. A wall across a predicted run clips that forecast. A stale position inside a container projects to a free face. The caller retains control of speed, balance, contacts and how much to trust the observation.

## Route checks

From `web/`, run

```sh
node --no-wasm-tier-up tests/swarm-routes.mjs --stress --profile
```

* On the district geometry, 25,001 synthetic approaches reached within 35 cm of a fixed destination, including 9,085 with an obstructed direct route. The test made 6,075,871 direction queries. It checked the walker position every 10.5 cm and found no wall incursions. Direction updates were spaced 21 cm apart.
* A narrow-wall regression checks that the predicted intercept stays on the perceived player's side. A corner regression is covered by the full stress run. A walker close to a corner can advance to the next visible vertex without turning back.
* In a two-way detour test, 75 standing disks in the shorter lane changed the sign of the approach. As the jam cleared the route returned to the shorter lane. In a separate test, moving the live player for 50 ticks had no effect on guidance to a supplied stale estimate.
* With 5,977 route clients querying at 5 Hz, a local Node run measured 0.156 ms per 20 ms tick, 0.256 ms at p95 and 0.364 ms at p99. This includes shared updates, 200 warm-up ticks and 1,000 measured ticks. Timing depends on concurrent work.

These tests isolate the planner using a fixed occupancy sample and synthetic motion estimates. They make no claim about how many physical walkers reach a fleeing player. Crowding on a clear line is managed by the flock and steering policy. The graph prices alternate routes around solid objects. It assumes the current 100 m district with well-separated rectangles. Recheck clearance and cost before using it on narrower or more complex levels.
