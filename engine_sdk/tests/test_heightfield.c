#include "zlab_heightfield.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static double now_s(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec + (double)ts.tv_nsec * 1e-9;
}

static void id_rot(float R[9]) {
    R[0]=1; R[1]=0; R[2]=0;
    R[3]=0; R[4]=1; R[5]=0;
    R[6]=0; R[7]=0; R[8]=1;
}

int main(void) {
    /* 64x64 m world = 40x40 chunks of 1.6 m */
    zlab_hf_t hf;
    if (zlab_hf_create(&hf, -32.0f, -32.0f, 40, 40, 0.0f) != 0) return 1;

    zlab_hf_box_t boxes[500];
    int nb = 0;
    /* Overhang balcony at (0,0) top z=2.8 m, plus ground slab z=0.45 m underneath */
    boxes[nb].cx = 0.0f; boxes[nb].cy = 0.0f; boxes[nb].cz = 0.225f;
    boxes[nb].hx = 2.0f; boxes[nb].hy = 2.0f; boxes[nb].hz = 0.225f; id_rot(boxes[nb].R); nb++;
    boxes[nb].cx = 0.0f; boxes[nb].cy = 0.0f; boxes[nb].cz = 2.65f;
    boxes[nb].hx = 2.0f; boxes[nb].hy = 2.0f; boxes[nb].hz = 0.15f; id_rot(boxes[nb].R); nb++;
    /* Deterministic rubble field */
    for (int i = 0; i < 498; i++) {
        float px = -20.0f + (float)((i * 37) % 40);
        float py = -20.0f + (float)((i * 53) % 40);
        if (fabsf(px) < 3.0f && fabsf(py) < 3.0f) px += 6.0f;
        float hz = 0.08f + 0.02f * (float)(i % 12);
        boxes[nb].cx = px; boxes[nb].cy = py; boxes[nb].cz = hz;
        boxes[nb].hx = 0.35f; boxes[nb].hy = 0.35f; boxes[nb].hz = hz;
        id_rot(boxes[nb].R); nb++;
    }

    int init_rebuilt = zlab_hf_rebuild_dirty_boxes(&hf, boxes, nb, 0);
    /* Verify overhang layer selection */
    float z_low = zlab_hf_query(&hf, 0.02f, 0.02f, 0.0f, 1.5f);
    float z_high = zlab_hf_query(&hf, 0.02f, 0.02f, 2.5f, 1.5f);
    if (fabsf(z_low - 0.45f) > 1e-3f || fabsf(z_high - 2.80f) > 1e-3f) {
        fprintf(stderr, "FAIL overhang z_low=%.3f z_high=%.3f\n", z_low, z_high);
        return 1;
    }
    /* Verify blast invalidation + 9-chunk rebuild timing (4.8 x 4.8 m zone) */
    zlab_hf_invalidate_aabb(&hf, -2.0f, -2.0f, 2.0f, 2.0f);
    boxes[1].cz = -10.0f; /* roof collapsed/removed */
    double t0 = now_s();
    int blast_chunks = zlab_hf_rebuild_dirty_boxes(&hf, boxes, nb, 0);
    double blast_us = (now_s() - t0) * 1e6;
    float z_after = zlab_hf_query(&hf, 0.02f, 0.02f, 2.5f, 1.5f);
    if (fabsf(z_after - 0.45f) > 1e-3f) {
        fprintf(stderr, "FAIL post-blast z_after=%.3f\n", z_after);
        return 1;
    }
    /* Benchmark 64 zombies x 51 feelers */
    float out51[51], f0[2] = {0.1f, 0.12f}, f1[2] = {0.1f, -0.12f}, gz = 0.0f;
    zlab_hf_sample_feelers_51(&hf, 0.0f, 0.0f, 4.0f, 0.0f, 1.0f, &gz, 1, f0, f1, 1.2f, out51);
    if (fabsf(out51[0]) > 1e-3f || fabsf(gz - 0.45f) > 1e-3f) {
        fprintf(stderr, "FAIL feelers gz=%.3f out0=%.3f\n", gz, out51[0]);
        return 1;
    }
    /* Verify exact single-limb NULL feeler zeros last 8 floats */
    zlab_hf_sample_feelers_51(&hf, 0.0f, 0.0f, 4.0f, 0.0f, 1.0f, &gz, 0, f0, NULL, 1.2f, out51);
    for (int i = 43; i < 51; i++) {
        if (out51[i] != 0.0f) { fprintf(stderr, "FAIL NULL feeler slot %d=%.3f\n", i, out51[i]); return 1; }
    }
    const int ITERS = 2000;
    volatile float sink = 0.0f;
    t0 = now_s();
    for (int it = 0; it < ITERS; it++) {
        for (int z = 0; z < 64; z++) {
            float zx = -10.0f + (float)(z % 8) * 2.5f;
            float zy = -10.0f + (float)(z / 8) * 2.5f;
            float gzi = 0.0f;
            zlab_hf_sample_feelers_51(&hf, zx, zy, 0.0f, 0.0f, 1.0f, &gzi, 1, f0, f1, 1.2f, out51);
            sink += out51[17];
        }
    }
    double q64_us = (now_s() - t0) / ITERS * 1e6;
    printf("HEIGHTFIELD OK: init=%d chunks  overhang=(%.2f, %.2f->%.2f)  blast=%d chunks in %.1f us  64z*51p=%.2f us (%.2f ns/probe)\n",
           init_rebuilt, z_low, z_high, z_after, blast_chunks, blast_us, q64_us, q64_us * 1000.0 / (64.0 * 56.0));
    (void)sink;
    zlab_hf_destroy(&hf);
    return 0;
}
