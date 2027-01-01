#ifndef ZLAB_INT8W_H
#define ZLAB_INT8W_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define ZLAB_INT8W_MAX_LAYERS 8
#define ZLAB_INT8W_MAX_DIM    512

typedef struct {
    uint32_t in_dim;
    uint32_t out_dim;
    uint32_t stride;    /* row stride padded to 16 bytes for SIMD */
    int8_t  *w;         /* [out_dim * stride] row-major symmetric INT8 */
    float   *scale;     /* [out_dim] decoded from FP16 */
    float   *bias;      /* [out_dim] decoded from FP16 */
} zlab_int8w_layer_t;

typedef struct {
    uint32_t n_obs;
    uint32_t n_act;
    uint32_t n_layers;
    float    obs_clip;
    float   *obs_mean;  /* [n_obs] */
    float   *obs_inv_sd;/* [n_obs] = 1.0f / obs_std */
    zlab_int8w_layer_t layers[ZLAB_INT8W_MAX_LAYERS];
    uint8_t *arena;     /* single contiguous allocation */
    size_t   arena_bytes;
} zlab_int8w_t;

/* Load ZINT8W01 with explicit layer_dims[n_layers+1] = {in0, out0, out1, ...},
 * OR load ZINT8W02 (self-describing header, layer_dims may be NULL). */
int  zlab_int8w_load_mem(zlab_int8w_t *net, const void *data, size_t bytes,
                         const uint32_t *layer_dims, uint32_t n_layers_hint);
int  zlab_int8w_load_file(zlab_int8w_t *net, const char *bin_path,
                          const uint32_t *layer_dims, uint32_t n_layers_hint);
/* Convenience: reads layer dims from policy.int8w.json and weights from weights.int8w.bin
 * inside `dir` (no external JSON library). */
int  zlab_int8w_load_dir(zlab_int8w_t *net, const char *dir);
void zlab_int8w_free(zlab_int8w_t *net);

/* Zero-allocation single-agent and batched (B >= 1) forward pass using elu_exp2_p3. */
void zlab_int8w_forward(const zlab_int8w_t *net, const float *obs, float *out);
void zlab_int8w_forward_batch(const zlab_int8w_t *net, int batch_n,
                              const float *obs_batch, float *out_batch);

/* Exact scalar twin of train/export_int8w.py elu_exp2_p3. */
float zlab_elu_exp2_p3(float v);

#ifdef __cplusplus
}
#endif

#endif /* ZLAB_INT8W_H */
