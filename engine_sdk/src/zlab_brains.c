#include "zlab_brains.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static uint32_t read_u32(const uint8_t *p) { uint32_t v; memcpy(&v, p, 4); return v; }
static inline float sigf(float x) { return 1.0f / (1.0f + expf(-x)); }
static inline float siluf(float x) { return x / (1.0f + expf(-x)); }
static inline float clipf(float x, float lo, float hi) { return x < lo ? lo : (x > hi ? hi : x); }

/* Row-major PyTorch Linear(W[out][in], b[out]) with optional SiLU */
static void pt_linear(const float *w, const float *b, const float *x, float *y,
                      int in_d, int out_d, int use_silu) {
    for (int r = 0; r < out_d; r++) {
        float s = b[r];
        const float *wr = w + (size_t)r * in_d;
        for (int c = 0; c < in_d; c++) s += wr[c] * x[c];
        y[r] = use_silu ? siluf(s) : s;
    }
}

/* Web TS flat layer: W[out][in] followed immediately by bias[out] */
static int ts_layer_tanh(const float *w, const float *x, float *y, int in_d, int out_d, int p) {
    int bp = p + in_d * out_d;
    for (int r = 0; r < out_d; r++) {
        float s = w[bp + r];
        for (int c = 0; c < in_d; c++) s += w[p++] * x[c];
        y[r] = tanhf(s);
    }
    return bp + out_d;
}

static int ts_layer_lin(const float *w, const float *x, float *y, int in_d, int out_d, int p) {
    int bp = p + in_d * out_d;
    for (int r = 0; r < out_d; r++) {
        float s = w[bp + r];
        for (int c = 0; c < in_d; c++) s += w[p++] * x[c];
        y[r] = s;
    }
    return bp + out_d;
}

static int ts_layer_silu(const float *w, const float *x, float *y, int in_d, int out_d, int p) {
    int bp = p + in_d * out_d;
    for (int r = 0; r < out_d; r++) {
        float s = w[bp + r];
        for (int c = 0; c < in_d; c++) s += w[p++] * x[c];
        y[r] = siluf(s);
    }
    return bp + out_d;
}

static int ts_layer_sig(const float *w, const float *x, float *y, int in_d, int out_d, int p) {
    int bp = p + in_d * out_d;
    for (int r = 0; r < out_d; r++) {
        float s = w[bp + r];
        for (int c = 0; c < in_d; c++) s += w[p++] * x[c];
        y[r] = sigf(s);
    }
    return bp + out_d;
}

static int parse_zbrn(zlab_brains_t *b, const uint8_t *buf, size_t bytes) {
    if (bytes < 16 || memcmp(buf, "ZBRN0001", 8) != 0) return -2;
    uint32_t n = read_u32(buf + 8);
    uint32_t tf = read_u32(buf + 12);
    size_t toc_end = 16u + (size_t)n * 48u;
    if (n == 0 || n > ZLAB_BRN_MAX_ENTRIES || toc_end + (size_t)tf * 4u > bytes) return -3;
    b->n_entries = n;
    b->total_floats = tf;
    b->data = (const float *)(buf + toc_end);
    for (uint32_t i = 0; i < n; i++) {
        const uint8_t *te = buf + 16u + (size_t)i * 48u;
        memcpy(b->entries[i].name, te, 31);
        b->entries[i].name[31] = 0;
        b->entries[i].offset_floats = read_u32(te + 32);
        b->entries[i].n_floats = read_u32(te + 36);
        b->entries[i].flags = read_u32(te + 40);
        if (b->entries[i].offset_floats + b->entries[i].n_floats > tf) return -4;
        b->entries[i].ptr = b->data + b->entries[i].offset_floats;
    }
    b->swarm_pack       = zlab_brains_find(b, "swarm_pack", NULL);
    b->swarm_waves      = zlab_brains_find(b, "swarm_waves", NULL);
    b->fever_gate       = zlab_brains_find(b, "fever_gate", NULL);
    b->wild_experts     = zlab_brains_find(b, "wild_crowd_experts", NULL);
    b->wild_variants    = zlab_brains_find(b, "wild_crowd_variants", NULL);
    b->wild_variant_meta= zlab_brains_find(b, "wild_crowd_variant_meta", NULL);
    b->hunt_net         = zlab_brains_find(b, "hunt_net", NULL);
    b->rally            = zlab_brains_find(b, "rally", NULL);
    b->pack_pulse       = zlab_brains_find(b, "pack_pulse", NULL);
    b->stride_gate      = zlab_brains_find(b, "stride_gate", NULL);
    b->surge_gate       = zlab_brains_find(b, "surge_gate", NULL);
    b->approach_net     = zlab_brains_find(b, "approach_net", NULL);
    b->search_net       = zlab_brains_find(b, "search_net", NULL);
    b->escape_net       = zlab_brains_find(b, "escape_net", NULL);
    b->traffic_net      = zlab_brains_find(b, "traffic_net", NULL);
    b->window_net       = zlab_brains_find(b, "window_net", NULL);
    b->window_net_v2    = zlab_brains_find(b, "window_net_v2", NULL);
    b->formation_net    = zlab_brains_find(b, "formation_net", NULL);
    b->ambush_weights   = zlab_brains_find(b, "ambush_weights", NULL);
    b->neck_attention   = zlab_brains_find(b, "neck_attention", NULL);
    b->attack_net       = zlab_brains_find(b, "attack_net", NULL);
    b->attack_hold      = zlab_brains_find(b, "attack_hold", NULL);
    b->attack_bite      = zlab_brains_find(b, "attack_bite", NULL);
    b->strike_net       = zlab_brains_find(b, "strike_net", NULL);
    b->lunge_weights    = zlab_brains_find(b, "lunge_weights", NULL);
    b->style_weights    = zlab_brains_find(b, "style_weights", NULL);
    b->crowd_attention  = zlab_brains_find(b, "crowd_attention", NULL);
    b->recall_net       = zlab_brains_find(b, "recall_net", NULL);
    b->renewal_net      = zlab_brains_find(b, "renewal_net", NULL);
    return 0;
}

int zlab_brains_load_file(zlab_brains_t *b, const char *path) {
    memset(b, 0, sizeof(*b));
    FILE *f = fopen(path, "rb");
    if (!f) return -1;
    fseek(f, 0, SEEK_END);
    long sz = ftell(f);
    fseek(f, 0, SEEK_SET);
    if (sz <= 0) { fclose(f); return -1; }
    uint8_t *buf = (uint8_t *)malloc((size_t)sz);
    if (!buf) { fclose(f); return -1; }
    size_t got = fread(buf, 1, (size_t)sz, f);
    fclose(f);
    if (got != (size_t)sz) { free(buf); return -1; }
    b->buf = buf;
    b->owns_buf = 1;
    int rc = parse_zbrn(b, buf, (size_t)sz);
    if (rc != 0) zlab_brains_free(b);
    return rc;
}

int zlab_brains_load_mem(zlab_brains_t *b, const void *data, size_t bytes) {
    memset(b, 0, sizeof(*b));
    if (!data) return -1;
    return parse_zbrn(b, (const uint8_t *)data, bytes);
}

void zlab_brains_free(zlab_brains_t *b) {
    if (b) {
        if (b->owns_buf) free(b->buf);
        memset(b, 0, sizeof(*b));
    }
}

const float *zlab_brains_find(const zlab_brains_t *b, const char *name, uint32_t *out_n) {
    for (uint32_t i = 0; i < b->n_entries; i++) {
        if (strcmp(b->entries[i].name, name) == 0) {
            if (out_n) *out_n = b->entries[i].n_floats;
            return b->entries[i].ptr;
        }
    }
    return NULL;
}

void zlab_swarm_run(const float *w, const float x[18], float out[5]) {
    float h[9];
    int k = 0;
    for (int j = 0; j < 8; j++) {
        float v = 0.0f;
        for (int i = 0; i < 18; i++) v += w[k++] * x[i];
        h[j] = v / sqrtf(1.0f + v * v);
    }
    h[8] = 1.0f;
    for (int j = 0; j < 5; j++) {
        float v = 0.0f;
        for (int i = 0; i < 9; i++) v += w[k++] * h[i];
        out[j] = v / sqrtf(1.0f + v * v);
    }
}

void zlab_hunt_run(const float *w, float mem[16], const float x[23], float out[3]) {
    float nxt[16];
    const int width = 39, head = 40 * 16;
    int p = 0;
    for (int j = 0; j < 16; j++) {
        float v = w[width * 16 + j];
        for (int k = 0; k < 23; k++) v += w[p++] * x[k];
        for (int k = 0; k < 16; k++) v += w[p++] * mem[k];
        float rate = j < 8 ? 0.80f : (j < 12 ? 0.31f : 0.115f);
        nxt[j] = mem[j] + rate * (tanhf(v) - mem[j]);
    }
    memcpy(mem, nxt, 16 * sizeof(float));
    p = head;
    for (int j = 0; j < 3; j++) {
        float v = w[head + 48 + j];
        for (int k = 0; k < 16; k++) v += w[p++] * nxt[k];
        out[j] = j ? sigf(v) : tanhf(v);
    }
}

void zlab_rally_run(const float *w, const float x[16], float out[2]) {
    for (int o = 0; o < 2; o++) {
        float s = 0.0f;
        for (int j = 0; j < 16; j++) s += w[o * 16 + j] * x[j];
        out[o] = sigf(s);
    }
}

void zlab_pack_pulse_run(const float *w, const float x[20], float out[5]) {
    for (int o = 0; o < 5; o++) {
        float s = 0.0f;
        for (int j = 0; j < 20; j++) s += w[o * 20 + j] * x[j];
        out[o] = o < 2 ? tanhf(s) : sigf(s);
    }
}

void zlab_stride_run(const float *w, const float x[18], float out[2]) {
    for (int o = 0; o < 2; o++) {
        float s = 0.0f;
        for (int j = 0; j < 18; j++) s += w[o * 18 + j] * x[j];
        out[o] = tanhf(s);
    }
}

void zlab_surge_run(const float *w, const float x[18], float out[2]) {
    for (int o = 0; o < 2; o++) {
        float s = 0.0f;
        for (int j = 0; j < 18; j++) s += w[o * 18 + j] * x[j];
        out[o] = sigf(s);
    }
}

void zlab_ambush_run(const float *w, const float x[20], float out[3]) {
    for (int o = 0; o < 3; o++) {
        float s = 0.0f;
        for (int j = 0; j < 20; j++) s += w[o * 20 + j] * x[j];
        out[o] = tanhf(s);
    }
}

float zlab_neck_run(const float *w, const float x[42]) {
    float s = 0.0f;
    for (int j = 0; j < 42; j++) s += w[j] * x[j];
    return s;
}

void zlab_approach_run(const float *w, const float x[48], float out[5]) {
    float h[40], c[24];
    int p = ts_layer_tanh(w, x, h, 48, 40, 0);
    p = ts_layer_tanh(w, h, c, 40, 24, p);
    ts_layer_lin(w, c, out, 24, 5, p);
    out[0] = sigf(out[0]);
    for (int k = 0; k < 4; k++) out[k + 1] = (x[2 + (k & 1)] / 0.45f + out[k + 1]) * (k < 2 ? 0.6f : 1.6f);
}

void zlab_search_run(const float *w, const float x[93], float *out_along, float *out_across) {
    static const float OFF[9] = {-5.4f, -2.8f, -1.24f, -0.46f, 0.0f, 0.46f, 1.24f, 2.8f, 5.4f};
    float a[64], b[48], y[83];
    int k = ts_layer_tanh(w, x, a, 93, 64, 0);
    k = ts_layer_tanh(w, a, b, 64, 48, k);
    ts_layer_lin(w, b, y, 48, 83, k);
    int best = 2;
    for (int j = 3; j < 83; j++) if (y[j] > y[best]) best = j;
    float sa = 0.0f, sb = 0.0f, n = 0.0f;
    k = 2;
    for (int fi = 0; fi < 9; fi++) {
        for (int si = 0; si < 9; si++) {
            float v = expf(y[k++] - y[best]);
            sa += v * OFF[fi];
            sb += v * OFF[si];
            n += v;
        }
    }
    *out_along = 0.55f * y[0] + 0.45f * sa / n;
    *out_across = 0.55f * y[1] + 0.45f * sb / n;
}

float zlab_escape_bearing(const float *w, const float x[84], float range) {
    float h[64], c[44], r[21], p[3], xy[18];
    int k = ts_layer_silu(w, x, h, 84, 64, 0);
    k = ts_layer_silu(w, h, c, 64, 44, k);
    ts_layer_lin(w, c, r, 44, 21, k);
    float hi = r[0] > r[1] ? r[0] : r[1];
    if (r[2] > hi) hi = r[2];
    float tot = 0.0f;
    for (int j = 0; j < 3; j++) { p[j] = expf(r[j] - hi); tot += p[j]; }
    for (int j = 0; j < 3; j++) p[j] /= tot;
    for (int j = 0; j < 18; j++) {
        xy[j] = (x[1 + (j & 1)] / 0.45f + r[3 + j]) * 0.8f * (float)(1 + ((j % 6) / 2));
    }
    float t_val = clipf((range - 1.45f) / 2.05f, 0.0f, 1.0f) + clipf((range - 3.5f) / 4.0f, 0.0f, 1.0f);
    int idx = t_val > 1.0f ? 2 : 0;
    float t = t_val - (float)idx * 0.5f;
    float lat = 0.0f, fwd = 0.0f;
    tot = 0.0f;
    for (int j = 0; j < 3; j++) {
        int a = idx + j * 6;
        float cov = j == 0 ? x[22] : (j == 2 ? x[18] : 0.0f);
        float wt = p[j] * (1.0f - 0.72f * cov);
        lat += wt * ((1.0f - t) * xy[a + 1] + t * xy[a + 3]);
        fwd += wt * ((1.0f - t) * xy[a] + t * xy[a + 2]);
        tot += wt;
    }
    fwd /= tot; lat /= tot;
    float denom = 0.55f * range > range + fwd ? 0.55f * range : range + fwd;
    return atan2f(lat, denom);
}

void zlab_traffic_run(const float *w, const float x[84], float out35[35]) {
    static const float ROUTES[7][2] = {
        {1.0f, 0.0f}, {0.63f, 0.0f}, {1.22f, 0.0f},
        {0.97f, -0.33f}, {0.97f, 0.33f}, {0.68f, -0.38f}, {0.68f, 0.38f}
    };
    float ctx[68], pair[16], msg[12], a[64], b[40], fac[30];
    memcpy(ctx, x, 44 * sizeof(float));
    memset(ctx + 44, 0, 24 * sizeof(float));
    for (int i = 0; i < 4; i++) {
        const float *px = x + 44 + 10 * i;
        if (px[0] == 0.0f) continue;
        int j = ts_layer_tanh(w, px, pair, 10, 16, 0);
        ts_layer_tanh(w, pair, msg, 16, 12, j);
        for (int c = 0; c < 12; c++) {
            ctx[44 + c] += 0.5f * msg[c];
            if (msg[c] > ctx[56 + c]) ctx[56 + c] = msg[c];
        }
    }
    int k = ts_layer_tanh(w, ctx, a, 68, 64, 11 * 16 + 17 * 12);
    k = ts_layer_tanh(w, a, b, 64, 40, k);
    ts_layer_lin(w, b, fac, 40, 30, k);
    int o = 0;
    for (int r = 0; r < 7; r++) {
        float u = (ROUTES[r][0] - 1.0f) / 0.37f;
        float v = ROUTES[r][1] / 0.38f;
        float row[6] = {1.0f, 0.43f * u, 0.30f * v, 0.24f * fabsf(v), 0.28f * u * u, 0.16f * u * v};
        for (int j = 0; j < 5; j++) {
            float s = 0.0f;
            for (int t = 0; t < 6; t++) s += row[t] * fac[5 * t + j];
            out35[o++] = j < 3 ? sigf(s) : s;
        }
    }
}

void zlab_window_run(const float *blob, int body_idx, const float x58[58], float out21[21]) {
    static const float BASIS[3][3] = {{1.0f, -0.70f, 0.0f}, {1.0f, 0.35f, -0.30f}, {1.0f, 0.35f, 0.30f}};
    const float *center = blob;
    const float *gain = blob + 58;
    const float *w = blob + 116;
    float x[84], h[64], z[40], v[21];
    for (int i = 0; i < 58; i++) x[i] = clipf((x58[i] - center[i]) * gain[i], -5.0f, 5.0f);
    memset(x + 58, 0, 26 * sizeof(float));
    if (body_idx >= 0 && body_idx < 26) x[58 + body_idx] = 1.0f;
    int off = ts_layer_tanh(w, x, h, 84, 64, 0);
    off = ts_layer_tanh(w, h, z, 64, 40, off);
    ts_layer_lin(w, z, v, 40, 21, off);
    for (int a = 0; a < 3; a++) {
        for (int j = 0; j < 7; j++) {
            float t = v[j] + BASIS[a][1] * v[j + 7] + BASIS[a][2] * v[j + 14];
            out21[a * 7 + j] = j == 6 ? t : sigf(t);
        }
    }
}

void zlab_window_v2_run(const float *blob, const float x58[58], const float morph8[8], float out21[21]) {
    static const float BASIS[3][3] = {{1.0f, -0.70f, 0.0f}, {1.0f, 0.35f, -0.30f}, {1.0f, 0.35f, 0.30f}};
    const float *center = blob;
    const float *gain = blob + 58;
    const float *mc = blob + 116;
    const float *mg = blob + 124;
    const float *w = blob + 132;
    float x[66], h[64], z[40], v[21];
    for (int i = 0; i < 58; i++) x[i] = clipf((x58[i] - center[i]) * gain[i], -5.0f, 5.0f);
    for (int i = 0; i < 8; i++) x[58 + i] = clipf((morph8[i] - mc[i]) * mg[i], -5.0f, 5.0f);
    int off = ts_layer_tanh(w, x, h, 66, 64, 0);
    off = ts_layer_tanh(w, h, z, 64, 40, off);
    ts_layer_lin(w, z, v, 40, 21, off);
    for (int a = 0; a < 3; a++) {
        for (int j = 0; j < 7; j++) {
            float t = v[j] + BASIS[a][1] * v[j + 7] + BASIS[a][2] * v[j + 14];
            out21[a * 7 + j] = j == 6 ? t : sigf(t);
        }
    }
}

void zlab_formation_run(const float *blob, const float x112[112], float out384[384]) {
    /* Generate permutations matching JS arrangements([0,1,2,3]) */
    int deals[24][4], nd = 0;
    for (int a = 0; a < 4; a++)
      for (int b = 0; b < 4; b++) if (b != a)
        for (int c = 0; c < 4; c++) if (c != a && c != b)
          for (int d = 0; d < 4; d++) if (d != a && d != b && d != c) {
              deals[nd][0] = a; deals[nd][1] = b; deals[nd][2] = c; deals[nd][3] = d; nd++;
          }
    /* blob = utility[16] + scale[1] + weights[...] */
    const float *w = blob + 17;
    float bids[4][64], f[32], emb[16];
    for (int i = 0; i < 4; i++) {
        int k = ts_layer_tanh(w, x112 + i * 28, f, 28, 32, 0);
        k = ts_layer_tanh(w, f, emb, 32, 16, k);
        ts_layer_lin(w, emb, bids[i], 16, 64, k);
    }
    for (int j = 0; j < 24; j++) {
        int ord[4];
        for (int r = 0; r < 4; r++) {
            ord[r] = 0;
            for (int q = 0; q < 4; q++) if (deals[j][q] == r) ord[r] = q;
        }
        for (int z = 0; z < 16; z++) {
            float logit = 0.0f;
            for (int r = 0; r < 4; r++) logit += bids[ord[r]][r * 16 + z];
            out384[j * 16 + z] = sigf(logit);
        }
    }
}

void zlab_attack_run(const float *w, float mem[8], float *prev_gap,
                     int role, const float base9[9], float gap,
                     float off_axis, float height, float slip,
                     int deflected, float since_touch, float out9[9]) {
    float x[19];
    memcpy(x, base9, 9 * sizeof(float));
    x[9] = clipf(off_axis * 2.5f, -1.0f, 1.0f);
    x[10] = clipf((height - 1.05f) * 1.6f, -1.0f, 1.0f);
    x[11] = isfinite(*prev_gap) ? clipf((*prev_gap - gap) * 16.0f, -1.0f, 1.0f) : 0.0f;
    *prev_gap = gap;
    x[12] = clipf(slip, -1.0f, 1.0f);
    x[13] = deflected ? 1.0f : 0.0f;
    float st = 1.0f - 3.0f * since_touch;
    x[14] = st > 0.0f ? st : 0.0f;
    for (int j = 0; j < 4; j++) x[15 + j] = (role == j) ? 1.0f : 0.0f;
    int p = 0;
    for (int j = 0; j < 8; j++) {
        float v = w[p++] * mem[j];
        for (int f = 0; f < 19; f++) v += w[p++] * x[f];
        mem[j] += (j < 4 ? 0.52f : 0.105f) * (tanhf(v) - mem[j]);
    }
    for (int j = 0; j < 9; j++) {
        float v = w[p++];
        for (int f = 0; f < 8; f++) v += w[p++] * mem[f];
        out9[j] = 2.2f * tanhf(v * 0.55f);
    }
}

void zlab_strike_run(const float *w, const float x[36], float out32[32]) {
    float h[64], c[48];
    int p = ts_layer_tanh(w, x, h, 36, 64, 0);
    p = ts_layer_tanh(w, h, c, 64, 48, p);
    ts_layer_sig(w, c, out32, 48, 32, p);
}

void zlab_attention_step(const float *w, float h[12], const float sensor[6],
                         const float ctx[12], float out_state[5], float out[10]) {
    const float *ih_w = w;           /* 36x6 = 216 */
    const float *ih_b = ih_w + 216;  /* 36 */
    const float *hh_w = ih_b + 36;   /* 36x12 = 432 */
    const float *hh_b = hh_w + 432;  /* 36 */
    const float *rd_w = hh_b + 36;   /* 5x12 = 60 */
    const float *rd_b = rd_w + 60;   /* 5 */
    const float *p1_w = rd_b + 5;    /* 40x17 = 680 */
    const float *p1_b = p1_w + 680;  /* 40 */
    const float *p2_w = p1_b + 40;   /* 24x40 = 960 */
    const float *p2_b = p2_w + 960;  /* 24 */
    const float *p3_w = p2_b + 24;   /* 10x24 = 240 */
    const float *p3_b = p3_w + 240;  /* 10 */

    float tx[36], ty[36], pin[17], a[40], b[24];
    pt_linear(ih_w, ih_b, sensor, tx, 6, 36, 0);
    pt_linear(hh_w, hh_b, h, ty, 12, 36, 0);
    for (int k = 0; k < 12; k++) {
        float r = sigf(tx[k] + ty[k]);
        float z = sigf(tx[12 + k] + ty[12 + k]);
        float c = tanhf(tx[24 + k] + r * ty[24 + k]);
        h[k] = c + z * (h[k] - c);
    }
    pt_linear(rd_w, rd_b, h, out_state, 12, 5, 0);
    for (int k = 0; k < 5; k++) out_state[k] = sigf(out_state[k]);
    memcpy(pin, out_state, 5 * sizeof(float));
    memcpy(pin + 5, ctx, 12 * sizeof(float));
    pt_linear(p1_w, p1_b, pin, a, 17, 40, 1);
    pt_linear(p2_w, p2_b, a, b, 40, 24, 1);
    pt_linear(p3_w, p3_b, b, out, 24, 10, 0);
}

void zlab_recall_run(const float *w, const float pair[8], const float ctx3[3],
                     float out_emb[12], float out_val[3], float out_gate[2]) {
    const float *p1_w = w;           /* 24x8=192 */
    const float *p1_b = p1_w + 192;  /* 24 */
    const float *p2_w = p1_b + 24;   /* 12x24=288 */
    const float *p2_b = p2_w + 288;  /* 12 */
    const float *v1_w = p2_b + 12;   /* 32x12=384 */
    const float *v1_b = v1_w + 384;  /* 32 */
    const float *v2_w = v1_b + 32;   /* 20x32=640 */
    const float *v2_b = v2_w + 640;  /* 20 */
    const float *v3_w = v2_b + 20;   /* 3x20=60 */
    const float *v3_b = v3_w + 60;   /* 3 */
    const float *g1_w = v3_b + 3;    /* 12x3=36 */
    const float *g1_b = g1_w + 36;   /* 12 */
    const float *g2_w = g1_b + 12;   /* 2x12=24 */
    const float *g2_b = g2_w + 24;   /* 2 */

    float h24[24], h32[32], h20[20], h12[12];
    pt_linear(p1_w, p1_b, pair, h24, 8, 24, 1);
    pt_linear(p2_w, p2_b, h24, out_emb, 24, 12, 1);
    pt_linear(v1_w, v1_b, out_emb, h32, 12, 32, 1);
    pt_linear(v2_w, v2_b, h32, h20, 32, 20, 1);
    pt_linear(v3_w, v3_b, h20, out_val, 20, 3, 0);
    pt_linear(g1_w, g1_b, ctx3, h12, 3, 12, 1);
    pt_linear(g2_w, g2_b, h12, out_gate, 12, 2, 0);
}

void zlab_renewal_run(const float *w, const float pair[6], const float ctx5[5],
                      float out_emb[10], float out_renew[1], float out_val[3]) {
    const float *p1_w = w;           /* 20x6=120 */
    const float *p1_b = p1_w + 120;  /* 20 */
    const float *p2_w = p1_b + 20;   /* 10x20=200 */
    const float *p2_b = p2_w + 200;  /* 10 */
    const float *r1_w = p2_b + 10;   /* 24x10=240 */
    const float *r1_b = r1_w + 240;  /* 24 */
    const float *r2_w = r1_b + 24;   /* 12x24=288 */
    const float *r2_b = r2_w + 288;  /* 12 */
    const float *r3_w = r2_b + 12;   /* 1x12=12 */
    const float *r3_b = r3_w + 12;   /* 1 */
    const float *v1_w = r3_b + 1;    /* 20x5=100 */
    const float *v1_b = v1_w + 100;  /* 20 */
    const float *v2_w = v1_b + 20;   /* 3x20=60 */
    const float *v2_b = v2_w + 60;   /* 3 */

    float h20[20], h24[24], h12[12], hv[20];
    pt_linear(p1_w, p1_b, pair, h20, 6, 20, 1);
    pt_linear(p2_w, p2_b, h20, out_emb, 20, 10, 1);
    pt_linear(r1_w, r1_b, out_emb, h24, 10, 24, 1);
    pt_linear(r2_w, r2_b, h24, h12, 24, 12, 1);
    pt_linear(r3_w, r3_b, h12, out_renew, 12, 1, 0);
    pt_linear(v1_w, v1_b, ctx5, hv, 5, 20, 1);
    pt_linear(v2_w, v2_b, hv, out_val, 20, 3, 0);
}
