#include "zlab_int8w.h"

#include <dirent.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

static double now_s(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec + (double)ts.tv_nsec * 1e-9;
}

static char *read_text(const char *path) {
    FILE *f = fopen(path, "rb");
    if (!f) return NULL;
    fseek(f, 0, SEEK_END);
    long sz = ftell(f);
    fseek(f, 0, SEEK_SET);
    char *s = (char *)malloc((size_t)sz + 1u);
    if (!s) { fclose(f); return NULL; }
    size_t got = fread(s, 1, (size_t)sz, f);
    fclose(f);
    s[got] = 0;
    return s;
}

static int parse_float_array(const char *p, float *dst, int max_n) {
    while (*p && *p != '[') p++;
    if (*p != '[') return 0;
    p++;
    int n = 0;
    while (*p && *p != ']' && n < max_n) {
        char *end = NULL;
        dst[n++] = strtof(p, &end);
        if (end == p) break;
        p = end;
        while (*p == ' ' || *p == ',' || *p == '\n' || *p == '\r' || *p == '\t') p++;
    }
    return n;
}

static int check_track(const char *track_dir, const char *label, int *out_count, double *out_worst) {
    DIR *d = opendir(track_dir);
    if (!d) { fprintf(stderr, "Cannot open %s\n", track_dir); return 1; }
    struct dirent *ent;
    int count = 0, failed = 0;
    double worst = 0.0;
    while ((ent = readdir(d)) != NULL) {
        if (ent->d_name[0] == '.') continue;
        char dir[1024], jp[1200];
        snprintf(dir, sizeof(dir), "%s/%s", track_dir, ent->d_name);
        snprintf(jp, sizeof(jp), "%s/policy.int8w.json", dir);
        char *json = read_text(jp);
        if (!json) continue;

        zlab_int8w_t net;
        int rc = zlab_int8w_load_dir(&net, dir);
        if (rc != 0) {
            fprintf(stderr, "FAIL load %s/%s rc=%d\n", label, ent->d_name, rc);
            free(json); failed++; continue;
        }
        const char *tv = strstr(json, "\"test_vectors\"");
        if (!tv) { fprintf(stderr, "FAIL no test_vectors %s/%s\n", label, ent->d_name); zlab_int8w_free(&net); free(json); failed++; continue; }

        float obs[ZLAB_INT8W_MAX_DIM], ref[ZLAB_INT8W_MAX_DIM], got[ZLAB_INT8W_MAX_DIM];
        const char *p = tv;
        double max_err = 0.0;
        int vecs = 0;
        while ((p = strstr(p, "\"obs\":")) != NULL) {
            int no = parse_float_array(p + 6, obs, (int)net.n_obs);
            const char *pa = strstr(p, "\"action\":");
            if (!pa) break;
            int na = parse_float_array(pa + 9, ref, (int)net.n_act);
            if (no != (int)net.n_obs || na != (int)net.n_act) { failed++; break; }
            zlab_int8w_forward(&net, obs, got);
            for (uint32_t i = 0; i < net.n_act; i++) {
                double e = fabs((double)got[i] - (double)ref[i]);
                if (e > max_err) max_err = e;
                if (!isfinite(got[i])) { max_err = 999.0; }
            }
            vecs++;
            p = pa + 9;
        }
        if (max_err > worst) worst = max_err;
        if (vecs == 0 || max_err >= 0.04) {
            fprintf(stderr, "FAIL %s/%-22s vecs=%2d max_err=%.5f\n", label, ent->d_name, vecs, max_err);
            failed++;
        } else {
            printf("OK   %s/%-22s vecs=%2d max_err=%.5f (%u->%u)\n", label, ent->d_name, vecs, max_err, net.n_obs, net.n_act);
        }
        count++;
        zlab_int8w_free(&net);
        free(json);
    }
    closedir(d);
    *out_count = count;
    *out_worst = worst;
    return failed;
}

int main(int argc, char **argv) {
    const char *root = argc > 1 ? argv[1] : "../engine_export";
    char tdir[1024], ldir[1024];
    snprintf(tdir, sizeof(tdir), "%s/policies_int8w", root);
    snprintf(ldir, sizeof(ldir), "%s/policies_lite", root);

    int tc = 0, lc = 0;
    double tw = 0.0, lw = 0.0;
    int fails = check_track(tdir, "int8w", &tc, &tw);
    fails += check_track(ldir, "lite ", &lc, &lw);

    /* Quick single-agent throughput benchmark on engine_humanoid11 Teacher & Lite */
    char p_t[1024], p_l[1024];
    snprintf(p_t, sizeof(p_t), "%s/policies_int8w/engine_humanoid11", root);
    snprintf(p_l, sizeof(p_l), "%s/policies_lite/engine_humanoid11", root);
    zlab_int8w_t nt, nl;
    if (zlab_int8w_load_dir(&nt, p_t) == 0 && zlab_int8w_load_dir(&nl, p_l) == 0) {
        float obs[16 * 168];
        float out[16 * 26];
        for (int i = 0; i < 16 * 168; i++) obs[i] = (float)(i % 17 - 8) * 0.05f;
        const int ITERS = 5000;
        double t0 = now_s();
        for (int i = 0; i < ITERS; i++) zlab_int8w_forward(&nt, obs, out);
        double dt_t = (now_s() - t0) / ITERS * 1e6;
        t0 = now_s();
        for (int i = 0; i < ITERS; i++) zlab_int8w_forward(&nl, obs, out);
        double dt_l = (now_s() - t0) / ITERS * 1e6;
        t0 = now_s();
        for (int i = 0; i < ITERS; i++) zlab_int8w_forward_batch(&nl, 8, obs, out);
        double dt_b8 = (now_s() - t0) / (ITERS * 8.0) * 1e6;
        printf("BENCH(1T): teacher_int8w=%.2f us/z  lite_int8w=%.2f us/z  lite_b8=%.2f us/z  (checksum=%.4f)\n",
               dt_t, dt_l, dt_b8, out[0]);
        zlab_int8w_free(&nt);
        zlab_int8w_free(&nl);
    }

    printf("SUMMARY: teacher=%d (worst=%.5f)  lite=%d (worst=%.5f)  fails=%d\n", tc, tw, lc, lw, fails);
    return (fails == 0 && tc == 19 && lc == 19) ? 0 : 1;
}
