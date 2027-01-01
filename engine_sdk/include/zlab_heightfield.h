#ifndef ZLAB_HEIGHTFIELD_H
#define ZLAB_HEIGHTFIELD_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define ZLAB_HF_CHUNK_CELLS 32
#define ZLAB_HF_CELL_M      0.05f
#define ZLAB_HF_CHUNK_M     (ZLAB_HF_CHUNK_CELLS * ZLAB_HF_CELL_M) /* 1.6 m */
#define ZLAB_HF_MAX_LAYERS  4

typedef struct {
    float cx, cy, cz;       /* center in world meters */
    float hx, hy, hz;       /* half-extents */
    float R[9];             /* row-major 3x3 rotation (local->world) */
} zlab_hf_box_t;

typedef struct {
    uint8_t count;
    float   z[ZLAB_HF_MAX_LAYERS]; /* sorted ascending surface heights */
} zlab_hf_cell_t;

typedef struct {
    uint8_t dirty;
    zlab_hf_cell_t cells[ZLAB_HF_CHUNK_CELLS * ZLAB_HF_CHUNK_CELLS];
} zlab_hf_chunk_t;

typedef int (*zlab_hf_bake_fn)(float wx, float wy, float out_z[ZLAB_HF_MAX_LAYERS], void *user);

typedef struct {
    float origin_x, origin_y;
    int   chunks_x, chunks_y;
    float base_z;
    zlab_hf_chunk_t *chunks;
} zlab_hf_t;

int   zlab_hf_create(zlab_hf_t *hf, float origin_x, float origin_y,
                     int chunks_x, int chunks_y, float base_z);
void  zlab_hf_destroy(zlab_hf_t *hf);

/* Mark chunks overlapping world AABB dirty (e.g., explosion, wall breach, falling slab). */
void  zlab_hf_invalidate_aabb(zlab_hf_t *hf, float min_x, float min_y, float max_x, float max_y);

/* Rebuild dirty chunks using custom baker callback OR oriented-box list. Returns chunks rebuilt. */
int   zlab_hf_rebuild_dirty_cb(zlab_hf_t *hf, zlab_hf_bake_fn fn, void *user, int max_chunks);
int   zlab_hf_rebuild_dirty_boxes(zlab_hf_t *hf, const zlab_hf_box_t *boxes, int n_boxes, int max_chunks);

/* Query highest surface <= ref_z + max_step (supports overhangs/multi-story floors). */
float zlab_hf_query(const zlab_hf_t *hf, float wx, float wy, float ref_z, float max_step);

/* Exact twin of train/zlab/core.py:Lab.feel() / zenv.c:t_sense() (51 floats).
 * feeler0/feeler1: foot world XY (or hand site XY for crawlers); NULL if limb absent. */
void  zlab_hf_sample_feelers_51(const zlab_hf_t *hf,
                                float x, float y, float px, float py,
                                float scan_k, float *gz_inout, int first,
                                const float *feeler0_xy, const float *feeler1_xy,
                                float max_step, float out51[51]);

#ifdef __cplusplus
}
#endif

#endif /* ZLAB_HEIGHTFIELD_H */
