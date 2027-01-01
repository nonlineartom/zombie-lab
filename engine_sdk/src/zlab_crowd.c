#include "zlab_crowd.h"

#include <float.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint8_t *slurp(const char *path, size_t *out_bytes) {
    FILE *f = fopen(path, "rb");
    if (!f) return NULL;
    fseek(f, 0, SEEK_END);
    long sz = ftell(f);
    fseek(f, 0, SEEK_SET);
    if (sz <= 0) { fclose(f); return NULL; }
    uint8_t *b = (uint8_t *)malloc((size_t)sz);
    if (!b) { fclose(f); return NULL; }
    size_t got = fread(b, 1, (size_t)sz, f);
    fclose(f);
    if (got != (size_t)sz) { free(b); return NULL; }
    *out_bytes = (size_t)sz;
    return b;
}

int zlab_lod_load(zlab_lod_bank_t *bank, const char *walk_bin_path, const char *promo_bin_path) {
    memset(bank, 0, sizeof(*bank));
    size_t wb = 0, pb = 0;
    uint8_t *wraw = slurp(walk_bin_path, &wb);
    uint8_t *praw = slurp(promo_bin_path, &pb);
    if (!wraw || !praw || wb < 16 || pb < 12) { free(wraw); free(praw); return -1; }
    const float *wf = (const float *)wraw;
    const float *pf = (const float *)praw;
    if (wf[0] != 1.0f || wf[1] < 26.0f || wf[2] != 120.0f || !(wf[3] > 0.0f)) {
        free(wraw); free(praw); return -2;
    }
    if (pf[0] != 86.0f || pf[1] != 2.0f || pf[2] != 26.0f) {
        free(wraw); free(praw); return -3;
    }
    bank->total_links = (uint32_t)wf[1];
    bank->samples = (uint32_t)wf[2];
    bank->dt = wf[3];
    size_t expected = 4u + (size_t)bank->total_links * 7u * bank->samples;
    if (wb < expected * 4u) { free(wraw); free(praw); return -4; }
    bank->walk_data = (float *)malloc((expected - 4u) * 4u);
    bank->promo_raw = (float *)malloc(pb);
    if (!bank->walk_data || !bank->promo_raw) {
        free(wraw); free(praw); zlab_lod_free(bank); return -5;
    }
    memcpy(bank->walk_data, wf + 4, (expected - 4u) * 4u);
    memcpy(bank->promo_raw, pf, pb);
    bank->promo_rigs = (uint32_t)pf[2];
    bank->promo_floats = pb / 4u;
    free(wraw); free(praw);
    return 0;
}

void zlab_lod_free(zlab_lod_bank_t *bank) {
    if (bank) {
        free(bank->walk_data);
        free(bank->promo_raw);
        memset(bank, 0, sizeof(*bank));
    }
}

void zlab_lod_sample_frame(const zlab_lod_bank_t *bank, float phase01,
                           const float **out_pos, const float **out_rot) {
    float p = phase01 - floorf(phase01);
    uint32_t f = (uint32_t)(p * (float)bank->samples);
    if (f >= bank->samples) f = bank->samples - 1u;
    size_t stride = (size_t)bank->total_links * 7u;
    const float *base = bank->walk_data + (size_t)f * stride;
    *out_pos = base;
    *out_rot = base + (size_t)bank->total_links * 3u;
}

/* --- Coarse Dynamic Flow Field --- */
static inline int clampi(int v, int lo, int hi) { return v < lo ? lo : (v > hi ? hi : v); }

int zlab_flow_create(zlab_flow_t *fl, float origin_x, float origin_y, int w, int h, float cell_m) {
    memset(fl, 0, sizeof(*fl));
    size_t n = (size_t)w * (size_t)h;
    fl->w = w; fl->h = h;
    fl->origin_x = origin_x; fl->origin_y = origin_y; fl->cell_m = cell_m;
    fl->blocked = (uint8_t *)calloc(n, 1);
    fl->dist = (float *)malloc(n * sizeof(float));
    fl->heap_idx = (int *)malloc(n * 2u * sizeof(int));
    fl->heap_d = (float *)malloc(n * 2u * sizeof(float));
    if (!fl->blocked || !fl->dist || !fl->heap_idx || !fl->heap_d) {
        zlab_flow_destroy(fl);
        return -1;
    }
    for (size_t i = 0; i < n; i++) fl->dist[i] = 1e9f;
    fl->dirty = 1;
    return 0;
}

void zlab_flow_destroy(zlab_flow_t *fl) {
    if (fl) {
        free(fl->blocked); free(fl->dist); free(fl->heap_idx); free(fl->heap_d);
        memset(fl, 0, sizeof(*fl));
    }
}

void zlab_flow_set_rect_blocked(zlab_flow_t *fl, float x0, float y0, float x1, float y1, uint8_t is_blocked) {
    int ix0 = clampi((int)floorf((x0 - fl->origin_x) / fl->cell_m), 0, fl->w - 1);
    int ix1 = clampi((int)floorf((x1 - fl->origin_x) / fl->cell_m), 0, fl->w - 1);
    int iy0 = clampi((int)floorf((y0 - fl->origin_y) / fl->cell_m), 0, fl->h - 1);
    int iy1 = clampi((int)floorf((y1 - fl->origin_y) / fl->cell_m), 0, fl->h - 1);
    for (int y = iy0; y <= iy1; y++) {
        for (int x = ix0; x <= ix1; x++) {
            fl->blocked[y * fl->w + x] = is_blocked;
        }
    }
    fl->dirty = 1;
}

static void heap_push(zlab_flow_t *fl, int *sz, int idx, float d) {
    int i = (*sz)++;
    while (i > 0) {
        int p = (i - 1) >> 1;
        if (fl->heap_d[p] <= d) break;
        fl->heap_idx[i] = fl->heap_idx[p];
        fl->heap_d[i] = fl->heap_d[p];
        i = p;
    }
    fl->heap_idx[i] = idx;
    fl->heap_d[i] = d;
}

static int heap_pop(zlab_flow_t *fl, int *sz, float *out_d) {
    int top = fl->heap_idx[0];
    *out_d = fl->heap_d[0];
    int n = --(*sz);
    int li = fl->heap_idx[n];
    float ld = fl->heap_d[n];
    int i = 0;
    while (1) {
        int l = (i << 1) + 1, r = l + 1;
        if (l >= n) break;
        int m = (r < n && fl->heap_d[r] < fl->heap_d[l]) ? r : l;
        if (fl->heap_d[m] >= ld) break;
        fl->heap_idx[i] = fl->heap_idx[m];
        fl->heap_d[i] = fl->heap_d[m];
        i = m;
    }
    fl->heap_idx[i] = li;
    fl->heap_d[i] = ld;
    return top;
}

int zlab_flow_rebuild(zlab_flow_t *fl, const float *sources_xyb, int n_sources) {
    const int n = fl->w * fl->h;
    const int cap = n * 2;
    for (int i = 0; i < n; i++) fl->dist[i] = 1e9f;
    int hsz = 0;
    for (int s = 0; s < n_sources; s++) {
        int gx = clampi((int)floorf((sources_xyb[s * 3] - fl->origin_x) / fl->cell_m), 0, fl->w - 1);
        int gy = clampi((int)floorf((sources_xyb[s * 3 + 1] - fl->origin_y) / fl->cell_m), 0, fl->h - 1);
        float bias = sources_xyb[s * 3 + 2];
        int idx = gy * fl->w + gx;
        if (fl->blocked[idx]) continue;
        if (bias < fl->dist[idx]) {
            fl->dist[idx] = bias;
            heap_push(fl, &hsz, idx, bias);
        }
    }
    static const int DX[8] = {1,-1,0,0,1,1,-1,-1};
    static const int DY[8] = {0,0,1,-1,1,-1,1,-1};
    static const float STEP[8] = {1.0f,1.0f,1.0f,1.0f,1.4142135f,1.4142135f,1.4142135f,1.4142135f};
    int visited = 0;
    while (hsz > 0) {
        float d;
        int cur = heap_pop(fl, &hsz, &d);
        if (d > fl->dist[cur] + 1e-4f) continue;
        visited++;
        int cx = cur % fl->w, cy = cur / fl->w;
        for (int k = 0; k < 8; k++) {
            int nx = cx + DX[k], ny = cy + DY[k];
            if (nx < 0 || ny < 0 || nx >= fl->w || ny >= fl->h) continue;
            int ni = ny * fl->w + nx;
            if (fl->blocked[ni]) continue;
            float nd = d + STEP[k] * fl->cell_m;
            if (nd < fl->dist[ni] && hsz < cap - 1) {
                fl->dist[ni] = nd;
                heap_push(fl, &hsz, ni, nd);
            }
        }
    }
    fl->dirty = 0;
    return visited;
}

void zlab_flow_dir(const zlab_flow_t *fl, float wx, float wy, float *out_dx, float *out_dy) {
    int cx = clampi((int)floorf((wx - fl->origin_x) / fl->cell_m), 0, fl->w - 1);
    int cy = clampi((int)floorf((wy - fl->origin_y) / fl->cell_m), 0, fl->h - 1);
    float best = fl->dist[cy * fl->w + cx];
    int bx = cx, by = cy;
    for (int dy = -1; dy <= 1; dy++) {
        for (int dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            int nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= fl->w || ny >= fl->h) continue;
            float nd = fl->dist[ny * fl->w + nx];
            if (nd < best) { best = nd; bx = nx; by = ny; }
        }
    }
    float vx = (float)(bx - cx), vy = (float)(by - cy);
    float len = hypotf(vx, vy);
    if (len < 1e-5f) { *out_dx = 0.0f; *out_dy = 0.0f; }
    else { *out_dx = vx / len; *out_dy = vy / len; }
}

/* --- Unified Horde Director --- */
int zlab_horde_create(zlab_horde_t *h, uint32_t n_agents, uint32_t max_t0,
                      float world_ox, float world_oy, float world_size) {
    memset(h, 0, sizeof(*h));
    h->max_agents = n_agents;
    h->n_agents = n_agents;
    h->max_t0 = max_t0;
    h->hash_w = 64;
    h->hash_ox = world_ox;
    h->hash_oy = world_oy;
    h->hash_cell = world_size / (float)h->hash_w;
    h->agents = (zlab_agent_t *)calloc(n_agents, sizeof(zlab_agent_t));
    h->hash_head = (int32_t *)malloc((size_t)h->hash_w * (size_t)h->hash_w * sizeof(int32_t));
    h->hash_next = (int32_t *)malloc((size_t)n_agents * sizeof(int32_t));
    if (!h->agents || !h->hash_head || !h->hash_next) {
        zlab_horde_destroy(h);
        return -1;
    }
    uint32_t rng = 0x12345678u;
    for (uint32_t i = 0; i < n_agents; i++) {
        zlab_agent_t *a = &h->agents[i];
        a->id = i + 1u;
        a->body_id = (uint8_t)(i % 26u);
        a->role = (uint8_t)(i & 3u);
        a->tier = 2;
        a->profile = (uint8_t)(i % 5u);
        a->t0_slot = -1;
        rng = rng * 1664525u + 1013904223u;
        float rx = (float)(rng & 0xffffu) / 65535.0f;
        rng = rng * 1664525u + 1013904223u;
        float ry = (float)(rng & 0xffffu) / 65535.0f;
        a->x = world_ox + 4.0f + rx * (world_size - 8.0f);
        a->y = world_oy + 4.0f + ry * (world_size - 8.0f);
        a->phase = rx;
        a->last_call_t = -99.0f;
    }
    return 0;
}

void zlab_horde_destroy(zlab_horde_t *h) {
    if (h) {
        free(h->agents); free(h->hash_head); free(h->hash_next);
        memset(h, 0, sizeof(*h));
    }
}

void zlab_horde_step(zlab_horde_t *h, const zlab_brains_t *brains, zlab_flow_t *flow,
                     float px, float py, const zlab_sound_event_t *evt, float dt) {
    const int hw = h->hash_w;
    memset(h->hash_head, 0xff, (size_t)hw * (size_t)hw * sizeof(int32_t));
    for (uint32_t i = 0; i < h->n_agents; i++) {
        zlab_agent_t *a = &h->agents[i];
        int bx = clampi((int)floorf((a->x - h->hash_ox) / h->hash_cell), 0, hw - 1);
        int by = clampi((int)floorf((a->y - h->hash_oy) / h->hash_cell), 0, hw - 1);
        int b = by * hw + bx;
        h->hash_next[i] = h->hash_head[b];
        h->hash_head[b] = (int32_t)i;
    }

    /* Hysteresis tier assignment with exact persistent-ID state preservation */
    uint32_t t0_used = 0;
    for (uint32_t i = 0; i < h->n_agents; i++) {
        zlab_agent_t *a = &h->agents[i];
        float d = hypotf(a->x - px, a->y - py);
        uint8_t want = a->tier;
        if (a->tier == 0) {
            if (d > 18.0f) want = 1;
        } else if (a->tier == 1) {
            if (d < 14.0f && t0_used < h->max_t0) want = 0;
            else if (d > 48.0f) want = 2;
        } else {
            if (d < 40.0f) want = 1;
        }
        if (want == 0 && a->tier != 0 && t0_used >= h->max_t0) want = 1;
        if (want != a->tier) {
            float snap_h[12], snap_r[12];
            memcpy(snap_h, a->att_h, sizeof(snap_h));
            memcpy(snap_r, a->recall_emb, sizeof(snap_r));
            if (want < a->tier) h->promotions++; else h->demotions++;
            a->tier = want;
            a->switches++;
            a->t0_slot = (want == 0) ? (int32_t)t0_used : -1;
            /* Verify persistent-ID state continuity across tier switch */
            for (int k = 0; k < 12; k++) {
                float dh = fabsf(a->att_h[k] - snap_h[k]);
                float dr = fabsf(a->recall_emb[k] - snap_r[k]);
                if (dh > h->max_switch_drift) h->max_switch_drift = dh;
                if (dr > h->max_switch_drift) h->max_switch_drift = dr;
            }
        }
        if (a->tier == 0) {
            if (t0_used < h->max_t0) a->t0_slot = (int32_t)t0_used++;
            else { a->tier = 1; a->t0_slot = -1; h->demotions++; }
        }
    }
    h->n_t0 = t0_used;

    /* Staggered 5 Hz brains: update 1/12th of crowd per 60 Hz frame */
    uint32_t slice = h->tick % 12u;
    for (uint32_t i = slice; i < h->n_agents; i += 12u) {
        zlab_agent_t *a = &h->agents[i];
        float fx = 0.0f, fy = 0.0f;
        zlab_flow_dir(flow, a->x, a->y, &fx, &fy);

        int bx = clampi((int)floorf((a->x - h->hash_ox) / h->hash_cell), 0, hw - 1);
        int by = clampi((int)floorf((a->y - h->hash_oy) / h->hash_cell), 0, hw - 1);
        int peers = 0;
        float sep_x = 0.0f, sep_y = 0.0f, neighbor_arousal = 0.0f;
        for (int dy = -1; dy <= 1 && peers < 8; dy++) {
            for (int dx = -1; dx <= 1 && peers < 8; dx++) {
                int nx = bx + dx, ny = by + dy;
                if (nx < 0 || ny < 0 || nx >= hw || ny >= hw) continue;
                for (int32_t j = h->hash_head[ny * hw + nx]; j >= 0 && peers < 8; j = h->hash_next[j]) {
                    if ((uint32_t)j == i) continue;
                    const zlab_agent_t *b = &h->agents[j];
                    float ddx = a->x - b->x, ddy = a->y - b->y;
                    float d2 = ddx * ddx + ddy * ddy;
                    if (d2 > 0.0001f && d2 < 9.0f) {
                        peers++;
                        float inv = 1.0f / sqrtf(d2);
                        if (d2 < 1.5f) { sep_x += ddx * inv; sep_y += ddy * inv; }
                        if (b->arousal > neighbor_arousal) neighbor_arousal = b->arousal;
                    }
                }
            }
        }

        /* SwarmNet + HuntNet core 5 Hz decision */
        float sx18[18] = {0};
        sx18[0] = fx; sx18[1] = fy; sx18[2] = (float)peers * 0.125f;
        sx18[3] = sep_x * 0.25f; sx18[4] = sep_y * 0.25f; sx18[5] = a->arousal;
        zlab_swarm_run(brains->swarm_pack, sx18, a->swarm_last);

        float hx23[23] = {0};
        hx23[0] = fx; hx23[1] = fy; hx23[2] = a->arousal; hx23[3] = a->habituation;
        float h_out[3];
        zlab_hunt_run(brains->hunt_net, a->hunt_mem, hx23, h_out);

        /* Event-gated CrowdAttention + RecallNet (habituation) + RenewalNet (real breach) */
        if (evt && evt->active) {
            float ed = hypotf(a->x - evt->x, a->y - evt->y);
            float heard = evt->strength / (1.0f + ed * 0.04f);
            if (heard > 0.18f || neighbor_arousal > 0.35f) {
                float sens6[6] = {heard, a->habituation, neighbor_arousal, (float)a->profile * 0.25f, evt->is_real_breach ? 1.0f : 0.0f, 0.2f};
                float ctx12[12] = {fx, fy, a->vx, a->vy, (float)peers * 0.125f, a->arousal, 0,0,0,0,0,0};
                float st5[5];
                zlab_attention_step(brains->crowd_attention, a->att_h, sens6, ctx12, st5, a->last_att_out);

                if (!evt->is_real_breach) {
                    float pair8[8] = {heard, a->habituation, (float)peers * 0.125f, 0.3f, 0.1f, -0.2f, 0.0f, 0.4f};
                    float c3[3] = {a->habituation, heard, (float)a->profile * 0.25f};
                    float rval[3], rgate[2];
                    zlab_recall_run(brains->recall_net, pair8, c3, a->recall_emb, rval, rgate);
                    /* RecallNet dampens repeated false alarm response */
                    float damp = 0.18f + 0.12f * fabsf(tanhf(rgate[0]));
                    a->habituation = fminf(1.0f, a->habituation + damp);
                    a->arousal = fmaxf(0.05f, a->arousal * (1.0f - 0.35f * a->habituation));
                } else {
                    float pair6[6] = {heard, 1.0f, neighbor_arousal, a->habituation, 0.6f, 0.2f};
                    float c5[5] = {heard, 1.0f, a->habituation, neighbor_arousal, (float)a->profile * 0.25f};
                    float rn1[1], rv3[3];
                    zlab_renewal_run(brains->renewal_net, pair6, c5, a->renew_emb, rn1, rv3);
                    float boost = 0.55f + 0.35f * (1.0f / (1.0f + expf(-rn1[0])));
                    a->habituation *= 0.25f;
                    a->arousal = fminf(1.0f, a->arousal + boost);
                    a->last_call_t = h->sim_time;
                }
            }
        } else {
            /* Gentle social contagion decay / propagation */
            float spread = neighbor_arousal * 0.85f;
            if (spread > a->arousal) a->arousal = 0.85f * a->arousal + 0.15f * spread;
            else a->arousal *= 0.985f;
        }

        /* Doorway / crowd de-clumping via TrafficNet for dense T0/T1 */
        float speed = 0.65f + 0.85f * a->arousal;
        if (a->tier <= 1 && peers >= 3) {
            float tx84[84] = {0};
            tx84[0] = fx; tx84[1] = fy; tx84[2] = (float)peers * 0.25f;
            tx84[44] = 1.0f; tx84[45] = sep_x * 0.3f; tx84[46] = sep_y * 0.3f;
            float ty35[35];
            zlab_traffic_run(brains->traffic_net, tx84, ty35);
            speed *= (0.75f + 0.25f * ty35[0]);
        }

        float vx = fx * speed + sep_x * 0.35f;
        float vy = fy * speed + sep_y * 0.35f;
        float vn = hypotf(vx, vy);
        if (vn > 1.8f) { vx *= 1.8f / vn; vy *= 1.8f / vn; }
        a->vx = vx; a->vy = vy;
    }

    /* Integrate motion & stride phase for all 10,000 walkers */
    for (uint32_t i = 0; i < h->n_agents; i++) {
        zlab_agent_t *a = &h->agents[i];
        float nx = a->x + a->vx * dt;
        float ny = a->y + a->vy * dt;
        int gx = clampi((int)floorf((nx - flow->origin_x) / flow->cell_m), 0, flow->w - 1);
        int gy = clampi((int)floorf((ny - flow->origin_y) / flow->cell_m), 0, flow->h - 1);
        if (!flow->blocked[gy * flow->w + gx]) {
            a->x = nx; a->y = ny;
        }
        a->phase += hypotf(a->vx, a->vy) * dt * 0.9f;
        if (a->phase >= 1.0f) a->phase -= 1.0f;
    }
    h->sim_time += dt;
    h->tick++;
}

int zlab_horde_collect_t0(const zlab_horde_t *h, uint32_t *out_ids, int max_out) {
    int n = 0;
    for (uint32_t i = 0; i < h->n_agents && n < max_out; i++) {
        if (h->agents[i].tier == 0) out_ids[n++] = i;
    }
    return n;
}
