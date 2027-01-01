#include "zlab_int8w.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(__ARM_NEON)
#include <arm_neon.h>
#elif defined(__AVX2__)
#include <immintrin.h>
#endif

static uint32_t read_u32(const uint8_t *p) { uint32_t v; memcpy(&v, p, 4); return v; }
static uint16_t read_u16(const uint8_t *p) { uint16_t v; memcpy(&v, p, 2); return v; }
static float    read_f32(const uint8_t *p) { float v;    memcpy(&v, p, 4); return v; }
static size_t   align16(size_t x)          { return (x + 15u) & ~(size_t)15u; }

static float f16_to_f32(uint16_t h) {
    uint32_t s = (uint32_t)(h >> 15) & 1u;
    uint32_t e = (uint32_t)(h >> 10) & 0x1fu;
    uint32_t f = (uint32_t)(h & 0x3ffu);
    uint32_t out;
    if (e == 0) {
        if (f == 0) {
            out = s << 31;
        } else {
            e = 1;
            while ((f & 0x400u) == 0) { f <<= 1; e--; }
            f &= 0x3ffu;
            out = (s << 31) | ((e + (127u - 15u)) << 23) | (f << 13);
        }
    } else if (e == 31) {
        out = (s << 31) | (0xffu << 23) | (f << 13);
    } else {
        out = (s << 31) | ((e + (127u - 15u)) << 23) | (f << 13);
    }
    float res;
    memcpy(&res, &out, 4);
    return res;
}

float zlab_elu_exp2_p3(float v) {
    if (v > 0.0f) return v;
    if (v <= -18.0f) return -1.0f;
    float t = v * 1.4426950408889634f;
    float k = floorf(t);
    float f = t - k;
    float p = 0.22451634404563023f + 0.07908570124787015f * f;
    p = 0.6963905466553749f + p * f;
    p = 0.9998966910282049f + p * f;
    int ki = (int)k;
    uint32_t bits = (uint32_t)(ki + 127) << 23;
    float pow2k;
    memcpy(&pow2k, &bits, 4);
    return pow2k * p - 1.0f;
}

#if defined(__ARM_NEON)
static inline float dot_i8_f32_row(const int8_t *w, const float *x, uint32_t in_dim) {
    float32x4_t acc0 = vdupq_n_f32(0.0f);
    float32x4_t acc1 = vdupq_n_f32(0.0f);
    uint32_t k = 0;
    for (; k + 16u <= in_dim; k += 16u) {
        int8x16_t w8 = vld1q_s8(w + k);
        int16x8_t wlo = vmovl_s8(vget_low_s8(w8));
        int16x8_t whi = vmovl_s8(vget_high_s8(w8));
        acc0 = vfmaq_f32(acc0, vcvtq_f32_s32(vmovl_s16(vget_low_s16(wlo))),  vld1q_f32(x + k));
        acc1 = vfmaq_f32(acc1, vcvtq_f32_s32(vmovl_s16(vget_high_s16(wlo))), vld1q_f32(x + k + 4));
        acc0 = vfmaq_f32(acc0, vcvtq_f32_s32(vmovl_s16(vget_low_s16(whi))),  vld1q_f32(x + k + 8));
        acc1 = vfmaq_f32(acc1, vcvtq_f32_s32(vmovl_s16(vget_high_s16(whi))), vld1q_f32(x + k + 12));
    }
    float s = vaddvq_f32(vaddq_f32(acc0, acc1));
    for (; k < in_dim; k++) s += (float)w[k] * x[k];
    return s;
}
#elif defined(__AVX2__)
static inline float dot_i8_f32_row(const int8_t *w, const float *x, uint32_t in_dim) {
    __m256 acc0 = _mm256_setzero_ps();
    __m256 acc1 = _mm256_setzero_ps();
    uint32_t k = 0;
    for (; k + 16u <= in_dim; k += 16u) {
        __m128i b0 = _mm_loadl_epi64((const __m128i *)(w + k));
        __m128i b1 = _mm_loadl_epi64((const __m128i *)(w + k + 8));
        __m256  wf0 = _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(b0));
        __m256  wf1 = _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(b1));
        acc0 = _mm256_fmadd_ps(wf0, _mm256_loadu_ps(x + k), acc0);
        acc1 = _mm256_fmadd_ps(wf1, _mm256_loadu_ps(x + k + 8), acc1);
    }
    __m256 sum = _mm256_add_ps(acc0, acc1);
    __m128 lo = _mm256_castps256_ps128(sum);
    __m128 hi = _mm256_extractf128_ps(sum, 1);
    __m128 s4 = _mm_add_ps(lo, hi);
    s4 = _mm_hadd_ps(s4, s4);
    s4 = _mm_hadd_ps(s4, s4);
    float s = _mm_cvtss_f32(s4);
    for (; k < in_dim; k++) s += (float)w[k] * x[k];
    return s;
}
#else
static inline float dot_i8_f32_row(const int8_t *w, const float *x, uint32_t in_dim) {
    float s = 0.0f;
    for (uint32_t k = 0; k < in_dim; k++) s += (float)w[k] * x[k];
    return s;
}
#endif

static uint8_t *slurp_file(const char *path, size_t *out_bytes) {
    FILE *f = fopen(path, "rb");
    if (!f) return NULL;
    if (fseek(f, 0, SEEK_END) != 0) { fclose(f); return NULL; }
    long sz = ftell(f);
    if (sz <= 0) { fclose(f); return NULL; }
    if (fseek(f, 0, SEEK_SET) != 0) { fclose(f); return NULL; }
    uint8_t *buf = (uint8_t *)malloc((size_t)sz + 1u);
    if (!buf) { fclose(f); return NULL; }
    size_t got = fread(buf, 1, (size_t)sz, f);
    fclose(f);
    if (got != (size_t)sz) { free(buf); return NULL; }
    buf[sz] = 0;
    *out_bytes = (size_t)sz;
    return buf;
}

int zlab_int8w_load_mem(zlab_int8w_t *net, const void *data, size_t bytes,
                        const uint32_t *layer_dims, uint32_t n_layers_hint) {
    memset(net, 0, sizeof(*net));
    if (!data || bytes < 20) return -1;
    const uint8_t *buf = (const uint8_t *)data;
    int is_v2 = (memcmp(buf, "ZINT8W02", 8) == 0);
    if (!is_v2 && memcmp(buf, "ZINT8W01", 8) != 0) return -2;

    uint32_t n_obs = read_u32(buf + 8);
    uint32_t n_layers = read_u32(buf + 12);
    float obs_clip = read_f32(buf + 16);
    if (n_obs == 0 || n_obs > ZLAB_INT8W_MAX_DIM) return -3;
    if (n_layers == 0 || n_layers > ZLAB_INT8W_MAX_LAYERS) return -4;
    if (!isfinite(obs_clip) || obs_clip <= 0.0f) return -5;

    size_t pos = 20;
    uint32_t dims[ZLAB_INT8W_MAX_LAYERS + 1];
    if (is_v2) {
        if (pos + (size_t)(n_layers + 1u) * 4u > bytes) return -6;
        for (uint32_t i = 0; i <= n_layers; i++) {
            dims[i] = read_u32(buf + pos);
            pos += 4;
        }
    } else {
        if (!layer_dims || n_layers_hint != n_layers) return -7;
        for (uint32_t i = 0; i <= n_layers; i++) dims[i] = layer_dims[i];
    }
    if (dims[0] != n_obs) return -8;
    for (uint32_t i = 0; i < n_layers; i++) {
        if (dims[i] == 0 || dims[i + 1] == 0 || dims[i + 1] > ZLAB_INT8W_MAX_DIM) return -9;
    }

    if (pos + (size_t)n_obs * 8u > bytes) return -10;
    size_t mu_off = pos; pos += (size_t)n_obs * 4u;
    size_t sd_off = pos; pos += (size_t)n_obs * 4u;

    /* Compute single contiguous arena size */
    size_t arena_sz = align16((size_t)n_obs * sizeof(float)) * 2u;
    for (uint32_t i = 0; i < n_layers; i++) {
        uint32_t stride = (uint32_t)align16(dims[i]);
        arena_sz += align16((size_t)dims[i + 1] * stride);
        arena_sz += align16((size_t)dims[i + 1] * sizeof(float)) * 2u;
    }
    uint8_t *arena = (uint8_t *)calloc(1, arena_sz);
    if (!arena) return -11;

    size_t aoff = 0;
    net->n_obs = n_obs;
    net->n_act = dims[n_layers];
    net->n_layers = n_layers;
    net->obs_clip = obs_clip;
    net->arena = arena;
    net->arena_bytes = arena_sz;

    net->obs_mean = (float *)(arena + aoff); aoff += align16((size_t)n_obs * sizeof(float));
    net->obs_inv_sd = (float *)(arena + aoff); aoff += align16((size_t)n_obs * sizeof(float));
    for (uint32_t i = 0; i < n_obs; i++) {
        float mu = read_f32(buf + mu_off + i * 4u);
        float sd = read_f32(buf + sd_off + i * 4u);
        if (!isfinite(mu) || !isfinite(sd) || sd <= 0.0f) { zlab_int8w_free(net); return -12; }
        net->obs_mean[i] = mu;
        net->obs_inv_sd[i] = 1.0f / sd;
    }

    for (uint32_t l = 0; l < n_layers; l++) {
        uint32_t in_d = dims[l], out_d = dims[l + 1];
        uint32_t stride = (uint32_t)align16(in_d);
        size_t wbytes = (size_t)in_d * out_d;
        if (pos + wbytes > bytes) { zlab_int8w_free(net); return -13; }
        size_t w_off = pos; pos += wbytes;
        if (pos % 2u) pos++;
        size_t f16bytes = (size_t)out_d * 2u;
        if (pos + f16bytes * 2u > bytes) { zlab_int8w_free(net); return -14; }
        size_t s_off = pos; pos += f16bytes;
        size_t b_off = pos; pos += f16bytes;
        if (pos % 4u) pos += (4u - (pos % 4u));

        int8_t *w_dst = (int8_t *)(arena + aoff); aoff += align16((size_t)out_d * stride);
        float  *s_dst = (float  *)(arena + aoff); aoff += align16((size_t)out_d * sizeof(float));
        float  *b_dst = (float  *)(arena + aoff); aoff += align16((size_t)out_d * sizeof(float));
        for (uint32_t r = 0; r < out_d; r++) {
            memcpy(w_dst + (size_t)r * stride, buf + w_off + (size_t)r * in_d, in_d);
            s_dst[r] = f16_to_f32(read_u16(buf + s_off + r * 2u));
            b_dst[r] = f16_to_f32(read_u16(buf + b_off + r * 2u));
            if (!isfinite(s_dst[r]) || s_dst[r] <= 0.0f || !isfinite(b_dst[r])) {
                zlab_int8w_free(net);
                return -15;
            }
        }
        net->layers[l].in_dim = in_d;
        net->layers[l].out_dim = out_d;
        net->layers[l].stride = stride;
        net->layers[l].w = w_dst;
        net->layers[l].scale = s_dst;
        net->layers[l].bias = b_dst;
    }
    return 0;
}

int zlab_int8w_load_file(zlab_int8w_t *net, const char *bin_path,
                         const uint32_t *layer_dims, uint32_t n_layers_hint) {
    size_t bytes = 0;
    uint8_t *buf = slurp_file(bin_path, &bytes);
    if (!buf) { memset(net, 0, sizeof(*net)); return -1; }
    int rc = zlab_int8w_load_mem(net, buf, bytes, layer_dims, n_layers_hint);
    free(buf);
    return rc;
}

/* Minimal zero-dependency parser extracting "layers":[{"in":A,"out":B},...] from policy.int8w.json. */
int zlab_int8w_load_dir(zlab_int8w_t *net, const char *dir) {
    char jp[1024], bp[1024];
    int n1 = snprintf(jp, sizeof(jp), "%s/policy.int8w.json", dir);
    int n2 = snprintf(bp, sizeof(bp), "%s/weights.int8w.bin", dir);
    if (n1 < 0 || (size_t)n1 >= sizeof(jp) || n2 < 0 || (size_t)n2 >= sizeof(bp)) return -1;

    size_t jsz = 0;
    uint8_t *jbuf = slurp_file(jp, &jsz);
    if (!jbuf) return -2;
    const char *p = strstr((const char *)jbuf, "\"layers\"");
    if (!p) { free(jbuf); return -3; }
    const char *end = strchr(p, ']');
    if (!end) { free(jbuf); return -4; }

    uint32_t dims[ZLAB_INT8W_MAX_LAYERS + 1];
    uint32_t nl = 0;
    while (p < end && nl < ZLAB_INT8W_MAX_LAYERS) {
        const char *pin = strstr(p, "\"in\":");
        if (!pin || pin >= end) break;
        const char *pout = strstr(pin, "\"out\":");
        if (!pout || pout >= end) break;
        uint32_t in_d = (uint32_t)strtoul(pin + 5, NULL, 10);
        uint32_t out_d = (uint32_t)strtoul(pout + 6, NULL, 10);
        if (nl == 0) dims[0] = in_d;
        else if (dims[nl] != in_d) { free(jbuf); return -5; }
        dims[nl + 1] = out_d;
        nl++;
        p = pout + 6;
    }
    free(jbuf);
    if (nl == 0) return -6;
    return zlab_int8w_load_file(net, bp, dims, nl);
}

void zlab_int8w_free(zlab_int8w_t *net) {
    if (net) {
        free(net->arena);
        memset(net, 0, sizeof(*net));
    }
}

void zlab_int8w_forward(const zlab_int8w_t *net, const float *obs, float *out) {
    float buf_a[ZLAB_INT8W_MAX_DIM];
    float buf_b[ZLAB_INT8W_MAX_DIM];
    const float clip = net->obs_clip;
    for (uint32_t i = 0; i < net->n_obs; i++) {
        float v = (obs[i] - net->obs_mean[i]) * net->obs_inv_sd[i];
        if (v > clip) v = clip;
        else if (v < -clip) v = -clip;
        buf_a[i] = v;
    }
    const float *cur = buf_a;
    float *nxt = buf_b;
    for (uint32_t l = 0; l < net->n_layers; l++) {
        const zlab_int8w_layer_t *L = &net->layers[l];
        int last = (l + 1u == net->n_layers);
        float *dst = last ? out : nxt;
        for (uint32_t r = 0; r < L->out_dim; r++) {
            float acc = dot_i8_f32_row(L->w + (size_t)r * L->stride, cur, L->in_dim);
            float y = acc * L->scale[r] + L->bias[r];
            dst[r] = last ? y : zlab_elu_exp2_p3(y);
        }
        cur = dst;
        nxt = (dst == buf_b) ? buf_a : buf_b;
    }
}

void zlab_int8w_forward_batch(const zlab_int8w_t *net, int batch_n,
                              const float *obs_batch, float *out_batch) {
    for (int b = 0; b < batch_n; b++) {
        zlab_int8w_forward(net, obs_batch + (size_t)b * net->n_obs,
                           out_batch + (size_t)b * net->n_act);
    }
}
