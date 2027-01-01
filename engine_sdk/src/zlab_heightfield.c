#include "zlab_heightfield.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

static void insert_layer(zlab_hf_cell_t *c, float z) {
    /* Deduplicate close surfaces (within 1 cm) */
    for (int i = 0; i < c->count; i++) {
        if (fabsf(c->z[i] - z) < 0.01f) {
            if (z > c->z[i]) c->z[i] = z;
            return;
        }
    }
    if (c->count < ZLAB_HF_MAX_LAYERS) {
        int i = c->count++;
        while (i > 0 && c->z[i - 1] > z) { c->z[i] = c->z[i - 1]; i--; }
        c->z[i] = z;
    } else if (z > c->z[0]) {
        /* Keep top ZLAB_HF_MAX_LAYERS distinct surfaces */
        int i = 0;
        while (i + 1 < ZLAB_HF_MAX_LAYERS && c->z[i + 1] < z) { c->z[i] = c->z[i + 1]; i++; }
        c->z[i] = z;
    }
}

int zlab_hf_create(zlab_hf_t *hf, float origin_x, float origin_y,
                   int chunks_x, int chunks_y, float base_z) {
    memset(hf, 0, sizeof(*hf));
    if (chunks_x <= 0 || chunks_y <= 0) return -1;
    size_t n = (size_t)chunks_x * (size_t)chunks_y;
    zlab_hf_chunk_t *ch = (zlab_hf_chunk_t *)malloc(n * sizeof(zlab_hf_chunk_t));
    if (!ch) return -2;
    for (size_t i = 0; i < n; i++) {
        ch[i].dirty = 1;
        for (int k = 0; k < ZLAB_HF_CHUNK_CELLS * ZLAB_HF_CHUNK_CELLS; k++) {
            ch[i].cells[k].count = 1;
            ch[i].cells[k].z[0] = base_z;
        }
    }
    hf->origin_x = origin_x;
    hf->origin_y = origin_y;
    hf->chunks_x = chunks_x;
    hf->chunks_y = chunks_y;
    hf->base_z = base_z;
    hf->chunks = ch;
    return 0;
}

void zlab_hf_destroy(zlab_hf_t *hf) {
    if (hf) {
        free(hf->chunks);
        memset(hf, 0, sizeof(*hf));
    }
}

static inline int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }

void zlab_hf_invalidate_aabb(zlab_hf_t *hf, float min_x, float min_y, float max_x, float max_y) {
    int c0x = clampi((int)floorf((min_x - hf->origin_x) / ZLAB_HF_CHUNK_M), 0, hf->chunks_x - 1);
    int c1x = clampi((int)floorf((max_x - hf->origin_x) / ZLAB_HF_CHUNK_M), 0, hf->chunks_x - 1);
    int c0y = clampi((int)floorf((min_y - hf->origin_y) / ZLAB_HF_CHUNK_M), 0, hf->chunks_y - 1);
    int c1y = clampi((int)floorf((max_y - hf->origin_y) / ZLAB_HF_CHUNK_M), 0, hf->chunks_y - 1);
    for (int cy = c0y; cy <= c1y; cy++) {
        for (int cx = c0x; cx <= c1x; cx++) {
            hf->chunks[cy * hf->chunks_x + cx].dirty = 1;
        }
    }
}

int zlab_hf_rebuild_dirty_cb(zlab_hf_t *hf, zlab_hf_bake_fn fn, void *user, int max_chunks) {
    int rebuilt = 0;
    const int n = hf->chunks_x * hf->chunks_y;
    for (int ci = 0; ci < n; ci++) {
        if (!hf->chunks[ci].dirty) continue;
        if (max_chunks > 0 && rebuilt >= max_chunks) break;
        int cx = ci % hf->chunks_x, cy = ci / hf->chunks_x;
        float bx = hf->origin_x + (float)cx * ZLAB_HF_CHUNK_M;
        float by = hf->origin_y + (float)cy * ZLAB_HF_CHUNK_M;
        zlab_hf_chunk_t *ch = &hf->chunks[ci];
        for (int iy = 0; iy < ZLAB_HF_CHUNK_CELLS; iy++) {
            float wy = by + ((float)iy + 0.5f) * ZLAB_HF_CELL_M;
            for (int ix = 0; ix < ZLAB_HF_CHUNK_CELLS; ix++) {
                float wx = bx + ((float)ix + 0.5f) * ZLAB_HF_CELL_M;
                zlab_hf_cell_t *cell = &ch->cells[iy * ZLAB_HF_CHUNK_CELLS + ix];
                cell->count = 0;
                insert_layer(cell, hf->base_z);
                float zs[ZLAB_HF_MAX_LAYERS];
                int k = fn(wx, wy, zs, user);
                for (int j = 0; j < k && j < ZLAB_HF_MAX_LAYERS; j++) insert_layer(cell, zs[j]);
            }
        }
        ch->dirty = 0;
        rebuilt++;
    }
    return rebuilt;
}

static int box_top_at(const zlab_hf_box_t *b, float x, float y, float *out_z) {
    const float *R = b->R;
    if (fabsf(R[8]) < 1e-4f) return 0;
    float X = x - b->cx - R[2] * b->hz;
    float Y = y - b->cy - R[5] * b->hz;
    float Z = -(R[2] * X + R[5] * Y) / R[8];
    float lx = R[0] * X + R[3] * Y + R[6] * Z;
    float ly = R[1] * X + R[4] * Y + R[7] * Z;
    if (fabsf(lx) > b->hx || fabsf(ly) > b->hy) return 0;
    *out_z = b->cz + R[8] * b->hz + Z;
    return 1;
}

int zlab_hf_rebuild_dirty_boxes(zlab_hf_t *hf, const zlab_hf_box_t *boxes, int n_boxes, int max_chunks) {
    int rebuilt = 0;
    const int total = hf->chunks_x * hf->chunks_y;
    for (int ci = 0; ci < total; ci++) {
        zlab_hf_chunk_t *ch = &hf->chunks[ci];
        if (!ch->dirty) continue;
        if (max_chunks > 0 && rebuilt >= max_chunks) break;
        int cx = ci % hf->chunks_x, cy = ci / hf->chunks_x;
        float x0 = hf->origin_x + (float)cx * ZLAB_HF_CHUNK_M;
        float y0 = hf->origin_y + (float)cy * ZLAB_HF_CHUNK_M;
        float x1 = x0 + ZLAB_HF_CHUNK_M, y1 = y0 + ZLAB_HF_CHUNK_M;

        /* Reset chunk cells to base_z */
        for (int k = 0; k < ZLAB_HF_CHUNK_CELLS * ZLAB_HF_CHUNK_CELLS; k++) {
            ch->cells[k].count = 1;
            ch->cells[k].z[0] = hf->base_z;
        }
        /* Stamp only boxes overlapping this chunk's XY footprint */
        for (int bi = 0; bi < n_boxes; bi++) {
            const zlab_hf_box_t *b = &boxes[bi];
            float rx = fabsf(b->R[0]) * b->hx + fabsf(b->R[1]) * b->hy + fabsf(b->R[2]) * b->hz;
            float ry = fabsf(b->R[3]) * b->hx + fabsf(b->R[4]) * b->hy + fabsf(b->R[5]) * b->hz;
            float bx0 = b->cx - rx, bx1 = b->cx + rx;
            float by0 = b->cy - ry, by1 = b->cy + ry;
            if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) continue;
            int ix0 = clampi((int)floorf((bx0 - x0) / ZLAB_HF_CELL_M), 0, ZLAB_HF_CHUNK_CELLS - 1);
            int ix1 = clampi((int)floorf((bx1 - x0) / ZLAB_HF_CELL_M), 0, ZLAB_HF_CHUNK_CELLS - 1);
            int iy0 = clampi((int)floorf((by0 - y0) / ZLAB_HF_CELL_M), 0, ZLAB_HF_CHUNK_CELLS - 1);
            int iy1 = clampi((int)floorf((by1 - y0) / ZLAB_HF_CELL_M), 0, ZLAB_HF_CHUNK_CELLS - 1);
            for (int iy = iy0; iy <= iy1; iy++) {
                float wy = y0 + ((float)iy + 0.5f) * ZLAB_HF_CELL_M;
                for (int ix = ix0; ix <= ix1; ix++) {
                    float wx = x0 + ((float)ix + 0.5f) * ZLAB_HF_CELL_M;
                    float tz;
                    if (box_top_at(b, wx, wy, &tz)) {
                        insert_layer(&ch->cells[iy * ZLAB_HF_CHUNK_CELLS + ix], tz);
                    }
                }
            }
        }
        ch->dirty = 0;
        rebuilt++;
    }
    return rebuilt;
}

float zlab_hf_query(const zlab_hf_t *hf, float wx, float wy, float ref_z, float max_step) {
    float lx = (wx - hf->origin_x) / ZLAB_HF_CELL_M;
    float ly = (wy - hf->origin_y) / ZLAB_HF_CELL_M;
    int gx = (int)floorf(lx), gy = (int)floorf(ly);
    int max_gx = hf->chunks_x * ZLAB_HF_CHUNK_CELLS;
    int max_gy = hf->chunks_y * ZLAB_HF_CHUNK_CELLS;
    if (gx < 0 || gy < 0 || gx >= max_gx || gy >= max_gy) return hf->base_z;
    int cx = gx >> 5, cy = gy >> 5;
    int ix = gx & 31, iy = gy & 31;
    const zlab_hf_cell_t *cell = &hf->chunks[cy * hf->chunks_x + cx].cells[(iy << 5) | ix];
    float best = hf->base_z;
    float ceiling = ref_z + max_step;
    for (int i = 0; i < cell->count; i++) {
        float z = cell->z[i];
        if (z <= ceiling) best = z;
    }
    return best;
}

static inline float clip1(float v) { return v < -1.0f ? -1.0f : (v > 1.0f ? 1.0f : v); }

void zlab_hf_sample_feelers_51(const zlab_hf_t *hf,
                               float x, float y, float px, float py,
                               float scan_k, float *gz_inout, int first,
                               const float *feeler0_xy, const float *feeler1_xy,
                               float max_step, float out51[51]) {
    float ref = first ? hf->base_z : *gz_inout;
    float qref = ref;
    float g = 0.2f * (
        zlab_hf_query(hf, x, y, qref, max_step) +
        zlab_hf_query(hf, x + 0.15f, y, qref, max_step) +
        zlab_hf_query(hf, x - 0.15f, y, qref, max_step) +
        zlab_hf_query(hf, x, y + 0.15f, qref, max_step) +
        zlab_hf_query(hf, x, y - 0.15f, qref, max_step));
    float gz = *gz_inout + (g - *gz_inout) * (first ? 1.0f : 0.2f);
    *gz_inout = gz;

    float dx = px - x, dy = py - y;
    float n = hypotf(dx, dy);
    if (n < 1e-6f) n = 1e-6f;
    dx /= n; dy /= n;

    static const float SX[7] = {-0.35f, 0.0f, 0.2f, 0.4f, 0.62f, 0.9f, 1.25f};
    static const float SY[5] = {-0.45f, -0.2f, 0.0f, 0.2f, 0.45f};
    int o = 0;
    for (int i = 0; i < 7; i++) {
        float u = SX[i] * scan_k;
        for (int j = 0; j < 5; j++) {
            float v = SY[j] * scan_k;
            float h = zlab_hf_query(hf, x + u * dx - v * dy, y + u * dy + v * dx, gz, max_step) - gz;
            out51[o++] = clip1(h) * 2.0f;
        }
    }
    const float *feelers[2] = {feeler0_xy, feeler1_xy};
    for (int k = 0; k < 2; k++) {
        if (!feelers[k]) {
            for (int j = 0; j < 8; j++) out51[o++] = 0.0f;
            continue;
        }
        float fx = feelers[k][0], fy = feelers[k][1];
        for (int j = 0; j < 8; j++) {
            float u = 0.12f * (float)(j / 2) * scan_k;
            float v = ((j & 1) ? 0.07f : -0.07f) * scan_k;
            float h = zlab_hf_query(hf, fx + u * dx - v * dy, fy + u * dy + v * dx, gz, max_step) - gz;
            out51[o++] = clip1(h) * 4.0f;
        }
    }
}
