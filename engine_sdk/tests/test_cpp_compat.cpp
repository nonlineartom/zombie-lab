#include "zlab_brains.h"
#include "zlab_crowd.h"
#include "zlab_heightfield.h"
#include "zlab_int8w.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <vector>

int main(int argc, char **argv) {
    const std::string export_dir = (argc > 1) ? argv[1] : "../engine_export";

    // 1. zlab_int8w
    zlab_int8w_t net{};
    const std::string pol_dir = export_dir + "/policies_lite/engine_humanoid11";
    if (zlab_int8w_load_dir(&net, pol_dir.c_str()) != 0) {
        std::fprintf(stderr, "FAIL: zlab_int8w_load_dir(%s)\n", pol_dir.c_str());
        return 1;
    }
    std::vector<float> obs(net.n_obs, 0.0f);
    std::vector<float> act(net.n_act, 0.0f);
    zlab_int8w_forward(&net, obs.data(), act.data());
    for (float v : act) {
        if (!std::isfinite(v)) {
            std::fprintf(stderr, "FAIL: non-finite int8w output\n");
            zlab_int8w_free(&net);
            return 1;
        }
    }
    zlab_int8w_free(&net);

    // 2. zlab_brains (including WindowNetV2)
    zlab_brains_t brains{};
    const std::string brn_path = export_dir + "/brains/brains.zbrn";
    if (zlab_brains_load_file(&brains, brn_path.c_str()) != 0) {
        std::fprintf(stderr, "FAIL: zlab_brains_load_file(%s)\n", brn_path.c_str());
        return 1;
    }
    if (brains.window_net_v2 == nullptr) {
        std::fprintf(stderr, "FAIL: window_net_v2 missing in brains.zbrn\n");
        zlab_brains_free(&brains);
        return 1;
    }
    float x58[58]{};
    float morph8[8] = {0.0f, 0.95f, 1.65f, 0.9f, 0.0f, 1.0f, 1.0f, 0.14f};
    float out21[21]{};
    zlab_window_v2_run(brains.window_net_v2, x58, morph8, out21);
    float sum = 0.0f;
    for (float v : out21) sum += v;
    if (!std::isfinite(sum)) {
        std::fprintf(stderr, "FAIL: non-finite window_net_v2 output\n");
        zlab_brains_free(&brains);
        return 1;
    }

    // 3. zlab_heightfield
    zlab_hf_t hf{};
    if (zlab_hf_create(&hf, -8.0f, -8.0f, 10, 10, 0.0f) != 0) {
        std::fprintf(stderr, "FAIL: zlab_hf_create\n");
        zlab_brains_free(&brains);
        return 1;
    }
    float gz = 0.0f;
    float feel51[51]{};
    zlab_hf_sample_feelers_51(&hf, 0.0f, 0.0f, 0.0f, 0.0f, 1.0f, &gz, 1, nullptr, nullptr, 0.5f, feel51);
    zlab_hf_destroy(&hf);

    // 4. zlab_crowd (flow + horde + one step)
    zlab_flow_t flow{};
    zlab_horde_t horde{};
    if (zlab_flow_create(&flow, -16.0f, -16.0f, 32, 32, 1.0f) != 0 ||
        zlab_horde_create(&horde, 64, 8, -16.0f, -16.0f, 32.0f) != 0) {
        std::fprintf(stderr, "FAIL: flow/horde create\n");
        zlab_flow_destroy(&flow);
        zlab_horde_destroy(&horde);
        zlab_brains_free(&brains);
        return 1;
    }
    const float src[3] = {0.0f, 0.0f, 0.0f};
    zlab_flow_rebuild(&flow, src, 1);
    const zlab_sound_event_t evt{4.0f, 0.0f, 1.0f, 1, 1};
    zlab_horde_step(&horde, &brains, &flow, 0.0f, 0.0f, &evt, 1.0f / 60.0f);
    uint32_t t0[8]{};
    const int n_t0 = zlab_horde_collect_t0(&horde, t0, 8);
    if (n_t0 < 0 || n_t0 > 8) {
        std::fprintf(stderr, "FAIL: bad t0 count %d\n", n_t0);
        zlab_horde_destroy(&horde);
        zlab_flow_destroy(&flow);
        zlab_brains_free(&brains);
        return 1;
    }

    zlab_horde_destroy(&horde);
    zlab_flow_destroy(&flow);
    zlab_brains_free(&brains);
    std::printf("PASS test_cpp_compat (C++17, all 4 headers linked vs libzlab_sdk.a, n_t0=%d)\n", n_t0);
    return 0;
}
