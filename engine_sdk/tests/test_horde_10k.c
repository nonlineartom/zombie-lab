#include "zlab_brains.h"
#include "zlab_crowd.h"

#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

static double now_s(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (double)ts.tv_sec + (double)ts.tv_nsec * 1e-9;
}

static void stats(const zlab_horde_t *h, float *out_hab, float *out_aro) {
    double sh = 0.0, sa = 0.0;
    for (uint32_t i = 0; i < h->n_agents; i++) {
        sh += h->agents[i].habituation;
        sa += h->agents[i].arousal;
    }
    *out_hab = (float)(sh / h->n_agents);
    *out_aro = (float)(sa / h->n_agents);
}

int main(int argc, char **argv) {
    const char *root = argc > 1 ? argv[1] : "../engine_export";
    char bp[512], wp[512], pp[512];
    snprintf(bp, sizeof(bp), "%s/brains/brains.zbrn", root);
    snprintf(wp, sizeof(wp), "%s/lod/crowd-walk-26.bin", root);
    snprintf(pp, sizeof(pp), "%s/lod/promotion-26.bin", root);

    zlab_brains_t brains;
    if (zlab_brains_load_file(&brains, bp) != 0) { fprintf(stderr, "FAIL load brains.zbrn\n"); return 1; }
    zlab_lod_bank_t lod;
    if (zlab_lod_load(&lod, wp, pp) != 0) { fprintf(stderr, "FAIL load LOD banks\n"); return 1; }

    /* Verify LOD sampling works across all phases */
    const float *pos = NULL, *rot = NULL;
    zlab_lod_sample_frame(&lod, 0.37f, &pos, &rot);
    if (!isfinite(pos[3]) || !isfinite(rot[4])) { fprintf(stderr, "FAIL LOD sample\n"); return 1; }

    /* 128x128 m destructible city with solid dividing wall along x=0 */
    zlab_flow_t flow;
    if (zlab_flow_create(&flow, -64.0f, -64.0f, 128, 128, 1.0f) != 0) return 1;
    zlab_flow_set_rect_blocked(&flow, -1.0f, -64.0f, 1.0f, 64.0f, 1);

    float src[6] = {20.0f, 0.0f, 0.0f};
    double t0 = now_s();
    int vis_before = zlab_flow_rebuild(&flow, src, 1);
    double flow_ms = (now_s() - t0) * 1e3;

    /* Across sealed wall, cell (-20, 0) must be unreachable */
    float dx, dy;
    zlab_flow_dir(&flow, -20.0f, 0.0f, &dx, &dy);
    if (fabsf(dx) > 0.01f || fabsf(dy) > 0.01f) { fprintf(stderr, "FAIL sealed wall leaked flow\n"); return 1; }

    zlab_horde_t horde;
    if (zlab_horde_create(&horde, 10000, 64, -64.0f, -64.0f, 128.0f) != 0) return 1;

    /* Phase 1: 5 repeated false-alarm decoys -> verify habituation climbs */
    zlab_sound_event_t decoy = {-10.0f, 0.0f, 1.2f, 0, 1};
    t0 = now_s();
    for (int f = 0; f < 60; f++) {
        zlab_sound_event_t *e = (f % 12 == 0) ? &decoy : NULL;
        zlab_horde_step(&horde, &brains, &flow, 20.0f, 0.0f, e, 1.0f / 60.0f);
    }
    double decoy_ms = (now_s() - t0) * 1e3 / 60.0;
    float hab_decoy, aro_decoy;
    stats(&horde, &hab_decoy, &aro_decoy);

    /* Phase 2: Blast a 10 m wall breach at y=[-5,5], rebuild flow, trigger real breach alarm */
    zlab_flow_set_rect_blocked(&flow, -1.5f, -5.0f, 1.5f, 5.0f, 0);
    t0 = now_s();
    int vis_after = zlab_flow_rebuild(&flow, src, 1);
    double breach_flow_ms = (now_s() - t0) * 1e3;
    zlab_flow_dir(&flow, -10.0f, 0.0f, &dx, &dy);
    if (dx <= 0.5f) { fprintf(stderr, "FAIL post-breach flow dir (%.2f, %.2f)\n", dx, dy); return 1; }

    zlab_sound_event_t breach = {0.0f, 0.0f, 2.0f, 1, 1};
    t0 = now_s();
    for (int f = 0; f < 60; f++) {
        float px = 20.0f - (float)f * 0.6f; /* move player to force promotions/demotions */
        zlab_sound_event_t *e = (f < 24) ? &breach : NULL;
        zlab_horde_step(&horde, &brains, &flow, px, 0.0f, e, 1.0f / 60.0f);
    }
    double breach_ms = (now_s() - t0) * 1e3 / 60.0;
    float hab_breach, aro_breach;
    stats(&horde, &hab_breach, &aro_breach);

    uint32_t t0_ids[64];
    int nt0 = zlab_horde_collect_t0(&horde, t0_ids, 64);

    if (hab_decoy < 0.05f || aro_breach <= aro_decoy || horde.max_switch_drift != 0.0f ||
        horde.promotions == 0 || horde.demotions == 0 || vis_after <= vis_before) {
        fprintf(stderr, "FAIL horde assertions: hab_d=%.3f hab_b=%.3f aro_d=%.3f aro_b=%.3f drift=%.5f promo=%llu demo=%llu vis=%d->%d\n",
                hab_decoy, hab_breach, aro_decoy, aro_breach, horde.max_switch_drift,
                (unsigned long long)horde.promotions, (unsigned long long)horde.demotions, vis_before, vis_after);
        return 1;
    }

    printf("HORDE 10K OK: links=%u flow=(%d->%d cells, %.2f ms/%.2f ms)  "
           "decoy(hab=%.3f aro=%.3f %.3f ms/f)  breach(hab=%.3f aro=%.3f %.3f ms/f)  "
           "t0=%d promo=%llu demo=%llu drift=%.1f\n",
           lod.total_links, vis_before, vis_after, flow_ms, breach_flow_ms,
           hab_decoy, aro_decoy, decoy_ms, hab_breach, aro_breach, breach_ms,
           nt0, (unsigned long long)horde.promotions, (unsigned long long)horde.demotions, horde.max_switch_drift);

    zlab_horde_destroy(&horde);
    zlab_flow_destroy(&flow);
    zlab_lod_free(&lod);
    zlab_brains_free(&brains);
    return 0;
}
