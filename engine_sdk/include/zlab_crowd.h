#ifndef ZLAB_CROWD_H
#define ZLAB_CROWD_H

#include "zlab_brains.h"
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* --- 26-body LOD pose bank (crowd-walk-26.bin + promotion-26.bin) --- */
typedef struct {
    uint32_t total_links;
    uint32_t samples;
    float    dt;
    float   *walk_data;       /* [samples * total_links * 7] pos(3N) + quat(4N) */
    uint32_t promo_rigs;
    float   *promo_raw;       /* raw promotion-26.bin payload */
    size_t   promo_floats;
} zlab_lod_bank_t;

int  zlab_lod_load(zlab_lod_bank_t *bank, const char *walk_bin_path, const char *promo_bin_path);
void zlab_lod_free(zlab_lod_bank_t *bank);
void zlab_lod_sample_frame(const zlab_lod_bank_t *bank, float phase01,
                           const float **out_pos, const float **out_rot);

/* --- Dynamic Coarse Flow Field (1.0 m cells; replaces O(V^3) SwarmRoutes) --- */
typedef struct {
    int      w, h;
    float    origin_x, origin_y, cell_m;
    uint8_t *blocked;         /* 1 = wall/solid, 0 = walkable */
    float   *dist;            /* geodesic distance to nearest source */
    int     *heap_idx;
    float   *heap_d;
    int      dirty;
} zlab_flow_t;

int  zlab_flow_create(zlab_flow_t *fl, float origin_x, float origin_y, int w, int h, float cell_m);
void zlab_flow_destroy(zlab_flow_t *fl);
void zlab_flow_set_rect_blocked(zlab_flow_t *fl, float x0, float y0, float x1, float y1, uint8_t is_blocked);
/* Multi-source Dijkstra rebuild (sources: [sx, sy, cost_bias] * n_sources). Returns cells visited. */
int  zlab_flow_rebuild(zlab_flow_t *fl, const float *sources_xyb, int n_sources);
void zlab_flow_dir(const zlab_flow_t *fl, float wx, float wy, float *out_dx, float *out_dy);

/* --- Unified Tier-0/1/2 Horde Director with Persistent-ID Memory --- */
typedef struct {
    uint32_t id;
    uint8_t  body_id;         /* 0..25 */
    uint8_t  role;            /* 0..3 */
    uint8_t  tier;            /* 0=full physics, 1=LOD pose+5Hz, 2=flow crowd */
    uint8_t  profile;         /* attention susceptibility profile 0..4 */
    int32_t  t0_slot;         /* -1 when not in Tier-0 physics pool */
    uint32_t switches;
    float    x, y, vx, vy, yaw, phase;
    float    habituation;     /* [0..1] grows on false alarms, resets on renewal */
    float    arousal;         /* [0..1] excitation from real breach/calls */
    float    last_call_t;
    float    att_h[12];       /* CrowdAttention GRU state */
    float    recall_emb[12];  /* RecallNet personal history embedding */
    float    renew_emb[10];   /* RenewalNet state embedding */
    float    hunt_mem[16];    /* HuntNet leaky RNN state */
    float    swarm_last[5];
    float    last_att_out[10];
} zlab_agent_t;

typedef struct {
    float x, y;
    float strength;
    int   is_real_breach;     /* 1 = real threat/wall breach (triggers RenewalNet) */
    int   active;
} zlab_sound_event_t;

typedef struct {
    uint32_t max_agents;
    uint32_t n_agents;
    uint32_t max_t0;
    uint32_t n_t0;
    uint32_t tick;
    float    sim_time;
    zlab_agent_t *agents;
    /* Spatial hash (64x64 buckets over 128x128 m) */
    int      hash_w;
    float    hash_ox, hash_oy, hash_cell;
    int32_t *hash_head;
    int32_t *hash_next;
    /* Stats */
    uint64_t promotions, demotions;
    float    max_switch_drift;
} zlab_horde_t;

int  zlab_horde_create(zlab_horde_t *h, uint32_t n_agents, uint32_t max_t0,
                       float world_ox, float world_oy, float world_size);
void zlab_horde_destroy(zlab_horde_t *h);

/* Advance one 60 Hz frame: staggered 5 Hz brains (1/12th per frame), spatial hash,
 * attention/recall/renewal events, social contagion, hysteresis tier switches, and motion. */
void zlab_horde_step(zlab_horde_t *h, const zlab_brains_t *brains, zlab_flow_t *flow,
                     float px, float py, const zlab_sound_event_t *evt, float dt);

/* Helper: sort active Tier-0 indices by contact-island weight (LPT) for 4-worker dispatch. */
int  zlab_horde_collect_t0(const zlab_horde_t *h, uint32_t *out_ids, int max_out);

#ifdef __cplusplus
}
#endif

#endif /* ZLAB_CROWD_H */
