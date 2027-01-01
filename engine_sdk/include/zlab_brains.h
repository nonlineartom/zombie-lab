#ifndef ZLAB_BRAINS_H
#define ZLAB_BRAINS_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define ZLAB_BRN_MAX_ENTRIES 48

typedef struct {
    char     name[32];
    uint32_t offset_floats;
    uint32_t n_floats;
    uint32_t flags;
    const float *ptr;
} zlab_brain_entry_t;

typedef struct {
    uint32_t n_entries;
    uint32_t total_floats;
    zlab_brain_entry_t entries[ZLAB_BRN_MAX_ENTRIES];
    uint8_t *buf;
    int      owns_buf;
    const float *data;
    /* Resolved fast pointers */
    const float *swarm_pack, *swarm_waves, *fever_gate;
    const float *wild_experts, *wild_variants, *wild_variant_meta;
    const float *hunt_net, *rally, *pack_pulse, *stride_gate, *surge_gate;
    const float *approach_net, *search_net, *escape_net, *traffic_net;
    const float *window_net, *window_net_v2;
    const float *formation_net, *ambush_weights, *neck_attention;
    const float *attack_net, *attack_hold, *attack_bite, *strike_net;
    const float *lunge_weights, *style_weights;
    const float *crowd_attention, *recall_net, *renewal_net;
} zlab_brains_t;

/* Load brains.zbrn (ZBRN0001) from disk or memory buffer. Returns 0 on success. */
int  zlab_brains_load_file(zlab_brains_t *b, const char *path);
int  zlab_brains_load_mem(zlab_brains_t *b, const void *data, size_t bytes);
void zlab_brains_free(zlab_brains_t *b);
const float *zlab_brains_find(const zlab_brains_t *b, const char *name, uint32_t *out_n);

/* Zero-allocation FP32 forward passes (exact twins of web/src/ and research/crowd-attention). */
void zlab_swarm_run(const float *w189, const float x18[18], float out5[5]);
void zlab_hunt_run(const float *w691, float mem16[16], const float x23[23], float out3[3]);
void zlab_rally_run(const float *w32, const float x16[16], float out2[2]);
void zlab_pack_pulse_run(const float *w100, const float x20[20], float out5[5]);
void zlab_stride_run(const float *w36, const float x18[18], float out2[2]);
void zlab_surge_run(const float *w36, const float x18[18], float out2[2]);
void zlab_ambush_run(const float *w84, const float x20[20], float out3[3]);
float zlab_neck_run(const float *w42, const float x42[42]);

void zlab_approach_run(const float *w3069, const float x48[48], float out5[5]);
void zlab_search_run(const float *w13203, const float x93[93], float *out_along, float *out_across);
float zlab_escape_bearing(const float *w9245, const float x84[84], float range);
void zlab_traffic_run(const float *w8626, const float x84[84], float out35[35]);
void zlab_window_run(const float *blob9017, int body_idx, const float x58[58], float out21[21]);
/* Morphology-conditioned WindowNetV2: blob = center[58]+gain[58]+m_center[8]+m_gain[8]+w[7749] */
void zlab_window_v2_run(const float *blob7881, const float x58[58], const float morph8[8], float out21[21]);
void zlab_formation_run(const float *blob2561, const float x112[112], float out384[384]);

void zlab_attack_run(const float *w241, float mem8[8], float *prev_gap,
                     int role, const float base9[9], float gap,
                     float off_axis, float height, float slip,
                     int deflected, float since_touch, float out9[9]);
void zlab_strike_run(const float *w7056, const float x36[36], float out32[32]);

/* research/crowd-attention portable brains */
void zlab_attention_step(const float *w2739, float h12[12], const float sensor6[6],
                         const float ctx12[12], float out_state5[5], float out10[10]);
void zlab_recall_run(const float *w1729, const float pair8[8], const float ctx3[3],
                     float out_emb12[12], float out_val3[3], float out_gate2[2]);
void zlab_renewal_run(const float *w1110, const float pair6[6], const float ctx5[5],
                      float out_emb10[10], float out_renew1[1], float out_val3[3]);

#ifdef __cplusplus
}
#endif

#endif /* ZLAB_BRAINS_H */
