// Zombie Lab batched training environment (C, multithreaded, native MuJoCo 4.2).
//
// Same world, observation, action transform, player drive law and timing as train/zlab/core.py (Lab, "obs v2") and
// web/src/sim.ts; train/zfast/check_env.py compares this file against core.py step by step. Everything that is only
// for training (assist harness, pushes, limp settling, reward, resets, scripted player) lives here and nowhere else.
//
// No reference motion, gait clock or foot schedule. Non-motor forces on the zombie are contact, plus two training-only
// aids that are off at evaluation and do not exist in the browser: random chest pushes, and an assist harness (upward
// force and righting torque on the chest) whose strength each environment lowers as it succeeds.
#include <math.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <mujoco/mujoco.h>

#define MAXA 40
#define MAXT 48    // terrain pieces: mocap boxes t0.. added by env.py (terrain=True)
#define SCANX 7
#define SCANY 5
#define NFEEL 16                // and closer: 2 x 4 heights from each foot forward (each hand, for a crawler)
#define NSCAN (SCANX * SCANY)   // ground heights felt around and ahead, toward the player
#define NTRAIT 5   // l_arm, r_arm, l_leg, r_leg, neck strength (0..1), real motor limits
#define NSTYLE 3   // lean (rad), reach (0..1), vigour (0 slow and heavy .. 1 fast)
#define NBODYD 3   // rest pelvis height, rest head height, log(mass/70)
#define NCTX (NTRAIT + NSTYLE + NBODYD)
#define NPRIV 32
#define DT_CTRL 0.02
#define SUB 4

static inline double clampd(double x, double a, double b) { return x < a ? a : x > b ? b : x; }
static inline double sq(double x) { return x * x; }

// ---------------------------------------------------------------- parameters
#define PARAMS(X) \
  X(episode_s, 20) X(gamma, 0.99) X(act_filter, 0.4) \
  X(p_fallen, 0.5) X(p_crouch, 0.1) X(crouch_lean, 0.7) X(w_tuck, 0) \
  /* rhythm: pay for standing on both feet while the urge has stopped; how much slower a step is wanted when the urge sags; hands raised to the player up close */ \
  X(w_still, 0) X(air_urge, 0) X(w_raise, 0) \
  /* height that counts while neither foot is planted (share of standing height): under 0.7, sitting up on the knees earns nothing, so the hands stay down until a foot is under him */ \
  X(kneel_cap, 1) \
  /* a step that lands too soon after the last one costs; share of falls and charges after which the player stays standing against the body */ \
  X(c_quick, 0) X(p_crowd, 0) \
  /* share of starts on hands and feet, knees anywhere from nearly straight to nearly on the floor: the step between all fours and a crouch */ \
  X(p_bear, 0) \
  /* dead weight: tone 1 draws a loose spine and slack arms per zombie; stun: how long a fall knocks the strength out of it (1: 0.7 s lively to 2 s feeble, then 0.8 s to come back) */ \
  X(tone, 0) X(spine_lo, 0.25) X(stun, 0) \
  /* standing still when asked: a slope toward stopping, and a price for each foot put down meanwhile */ \
  X(w_stop, 0) X(c_stopstep, 0) \
  /* the grab: raising a hand pays only as far as it reaches out; hands on the player end the walk; one pull is one hand drawing in 12 cm while it holds; lean asked for at arm's length */ \
  X(raise_ext, 0) X(hold_stop, 0) X(w_claw, 0) X(near_lean, 0) \
  /* ds_pay: share of a step's pay that depends on both feet having been down first. turn_free: hips may lag this far (rad) before facing or progress costs, the chest half of it */ \
  X(ds_pay, 0) X(turn_free, 0) X(cr_face, 0) \
  /* lean_avg 1: lean and side slump are judged on their average over a second, so the trunk may rock about them; side slump of its own (characters.json "side", rad, left positive) */ \
  X(lean_avg, 0) X(lean_line, 0) \
  /* the spine has set bent forward: share of the zombie's own lean; also turns on its side bend */ \
  X(stoop, 0) \
  /* step_free 1: steps cost nothing while it is being carried along; p_walkin: share of the player's charges that are only a walk into it, leaning on for longer */ \
  X(step_free, 0) X(p_walkin, 0.3) \
  /* kneel_hand: share of a planted foot's credit that needs a hand to have pushed in the last half second. claw_m: how far a hand draws in for one pull. hold_move: a resting hand on him pays this much less */ \
  X(c_kneel, 0) X(feeble, 0) X(kneel_hand, 0) X(claw_m, 0.12) X(hold_move, 0) \
  /* in_shot: up close, face and raised hands pay less when he cannot see the face: over or under the picture, or behind its own arm */ \
  X(in_shot, 0) \
  /* crawler: chin 25 degrees up far off, 45 at his feet; no rolling from side to side; a hand on his leg */ \
  X(cr_face_near, 0) X(cr_roll, 0) X(cr_grab, 0) X(term_fall, 0) \
  X(push, 0) X(push_scale, 1) X(charge, 0) \
  X(assist, 0) X(assist_force, 0.8) X(assist_right, 0.3) X(assist_dn, 0.06) X(assist_up, 0.03) X(assist_test, 0.15) \
  X(strength, 1) X(fric_lo, 0.7) X(fric_hi, 1.2) \
  X(neck_lo, 0) X(neck_hi, 1) X(trait_p, 0) X(trait_min_arm, 0.0) X(trait_min_leg, 0.3) X(trait_switch_s, 12) X(chr_p, 0) \
  X(chr_cmd, 0) X(speed_lo, 0.35) X(speed_hi, 1.3) X(lurch, 0.6) X(lean_lo, 0.05) X(lean_hi, 0.45) X(reach_lo, 0) X(reach_hi, 1) X(vig_lo, 0) X(vig_hi, 1) \
  X(w_head, 1.2) X(w_pelvis, 1.5) X(w_up, 1.0) X(w_track, 1.8) X(track_sigma, 0.35) X(w_face, 0.6) X(w_look, 0.12) \
  X(w_lean, 0.5) X(w_reach, 0.7) X(w_grab, 0.4) X(w_hands, 0.3) X(w_handlift, 1.5) X(w_step, 6) X(w_both, 0.8) X(w_stance, 0.1) X(w_flight, 0.4) \
  X(air_target, 0.5) X(knee_target, 0.95) X(rise_slow, 0.3) X(rise_fast, 0.95) X(c_ahead, 0) X(c_stamp, 0.6) \
  X(c_rate, 0.35) X(c_rate_down, 0.08) X(c_tau, 0.15) X(c_tau_down, 0.03) X(c_pow, 0.25) X(c_qvel, 0.02) X(qvel_free, 7) \
  X(c_slip, 0.6) X(c_splay, 2.0) X(c_vz, 1.0) X(c_devi, 0.1) X(c_lat, 0.3) X(c_side, 0.1) X(c_limit, 0.8) X(c_kick, 1.5) X(c_super, 0.25) X(super_wkg, 6) \
  X(cr_belly, 1.2) X(cr_head, 0.4) X(cr_stroke, 14) X(cr_both, 1.0) X(cr_lift, 1.0) X(cr_bounce, 1.0) X(cr_reach, 0.4) X(cr_pull, 0.33) X(cr_hold, 1.1) X(cr_tap, 3) X(cr_haul, 90) X(cr_flat, 0.18) X(cr_press, 0.7) X(w_near, 0.5) \
  /* loophole fixes, 28 Dec: set the first of each line to 0 to switch it off */ \
  X(c_com, 2.0) X(com_slow, 0.25) X(com_fast, 0.9) \
  X(c_fling, 4) \
  X(c_swing, 1) X(swing_free, 0.06) \
  X(c_neck, 0.4) X(neck_free, 0.55) X(neck_back, 0.2) X(c_gaze, 0.3) X(gaze_over, 0) \
  X(super_walk, 5) \
  X(c_lift, 1.0) X(lift_free, 0.07) \
  X(ds_target, 0.14) X(air_span, 0.4) X(air_over, 1.3) X(limp, 0) \
  X(slow_track, 0.6) X(over_track, 0.5) \
  X(w_hold, 0.8) \
  X(c_slam, 0.3) X(slam_free, 0.8) \
  X(cr_plant, 0.6) X(cr_skate, 0.12) X(cr_rattle, 1.5) \
  X(assist_top, 0.88) X(assist_floor, 0)   X(vig_muscle, 0) \
  X(cr_travel, 0.15) X(cr_idle, 0.5) \
  /* the face up close: height of the player's eyes, how sharply the face must meet them (rad), how much further the neck may tip back near him */ \
  X(eye_z, 1.62) X(near_sig, 0.3) X(near_back, 0.2) \
  /* limp: how much slower the weaker leg folds and swings once he is on his feet, by how much weaker it is than the other (hip and knee flexors only; it still pushes at full speed) */ \
  X(limp_flex, 0) \
  /* terrain (only with the pieces in the model): share of starts on flat ground; tallest piece at full difficulty as a share of the rest pelvis height; steepest tilt, rad; \
     share of pieces that give way when stood on; how often (per s) one near it collapses or heaves; difficulty steps up and down; noise on the felt heights, m */ \
  X(t_flat, 0.15) X(t_high, 0.62) X(t_tilt, 0.24) X(t_loose, 0.25) X(t_event, 0.35) X(t_up, 0.03) X(t_dn, 0.03) X(t_noise, 0.012) X(w_climb, 2.0) X(t_recycle, 1) \
  /* faced with something too tall to step onto: getting on over it is paid however it is done, hands and knees included, and so is each bit of height won */ \
  X(w_clamber, 0) \
  /* 1 to 5: only this kind of ground (for tests); 0: any */ \
  X(t_kind, 0) \
  /* share of uneven worlds that are blocks or walls, the two that beat them (29 Dec); 0: all five alike */ \
  X(t_tough, 0) \
  /* 1: the player stands still (for tests) */ \
  X(bot_still, 0) \
  /* training-only sim-to-sim domain randomization (0 = disabled; zero parity impact) */ \
  X(dr_mass, 0) X(dr_pd, 0) X(dr_damp, 0) X(dr_sol, 0) X(dr_touch, 0) X(dr_delay, 0)
enum {
#define X(n, v) P_##n,
  PARAMS(X)
#undef X
  NP
};
static const char* PNAME[NP] = {
#define X(n, v) #n,
    PARAMS(X)
#undef X
};
static const double PDEF[NP] = {
#define X(n, v) v,
    PARAMS(X)
#undef X
};

// logged per control step / per episode
#define STATS(X) \
  X(steps) X(gate) X(up) X(v_toward) X(cmd) X(touch) \
  X(r_height) X(r_track) X(r_face) X(r_look) X(r_lean) X(r_reach) X(r_hands) X(r_gait) X(r_cost) X(rew) \
  X(eps) X(ep_fallen) X(ep_fallen_ok) X(ep_test) X(ep_test_ok) X(ep_stand) X(ep_stand_ok) X(ep_falls) X(ep_level) X(ep_dist_ok) X(bad) \
  X(steps_l) X(steps_r) X(knee_l) X(knee_r) X(air_l) X(air_r) X(ep_chr) X(ep_chr_ok) X(ep_lchr) X(rise_n) X(rise_t) X(pwr) X(pwr_hi) X(tlev) X(ep_t) X(ep_t_ok) X(tmax)
enum {
#define X(n) S_##n,
  STATS(X)
#undef X
  NS
};
static const char* SNAME[NS] = {
#define X(n) #n,
    STATS(X)
#undef X
};

// ---------------------------------------------------------------- body tables
typedef struct {
  int side, knee, hipy, hipx, hipz, anky;          // motor indices
  int heel, toe, kneeS;                            // touch sensor addresses
  int foot, thigh, heel_site, toe_site;            // body and site ids
} Leg;
typedef struct {
  int side, hand_s, hand_site, upper, fore, elbow; // touch address (-1 if none), site id, body ids, motor index
  double len;
} Arm;
typedef struct {
  mjModel* m;
  int nact, ntouch, nobs;
  int pelvis, player, chest, head, head_site;
  int rq, rv, pxq, pyq, pxv, pyv, apx, apy;
  int jq[MAXA], jv[MAXA], limb[MAXA];              // limb: -1 trunk, 0..4 as traits
  double lo[MAXA], hi[MAXA], scale[MAXA], force0[2 * MAXA];
  int nleg, narm, s_pelvis, s_chest;
  double line0;                                    // hips-to-neck line standing straight, rad
  Leg leg[2];
  Arm arm[2];
  int has_limb[NTRAIT];
  int necky, neckx; double sole0[2];               // neck motors (-1: none), height of each foot's lowest touch site at rest
  int flexor[MAXA], lumbar[MAXA], head_geom;                     // flexor: 1 for the hip and knee motors that fold a leg (positive angle folds)
  double wmax[MAXA];                               // speed at which a muscle has no force left, rad/s (0: none given)
  double mass, weight, head_rest, pel_rest, hip_w, touch_r, body_r, player_z, floor_fric;  // body_r: pelvis-to-player distance at trunk contact
  int floor, nt, tgeom[MAXT], tmoc[MAXT]; double tsz[MAXT][3], scan_k;   // terrain pieces: geom, mocap index, half sizes; spacing of the felt points
  int crawler, has_chr;
  double chr[12];                                  // its own character (model/characters.json): 4 limbs, neck, lean, reach, vigour, speed m/s
} Body;

typedef struct {
  Body* b;
  mjModel* m;
  mjData* d;
  uint64_t s[4];
  double prev[MAXA], raw[MAXA];                    // filtered and raw last action
  double speed_cmd, base_speed, lurch_t, ctx[NCTX];
  int going; double lurch;
  double hold, prog, asked, hprev[2];               // crawl: how firmly a hand is anchored ahead (smoothed), progress made and asked for
  double press;                                    // crawl: how firmly belly and chest rest on the floor, smoothed
  double ptop[2], padv[2], travel[2], hpos[2][2];  // crawl: how far ahead the hand was planted, ground the body made since, length of the pull so far (arm lengths), where the hand was planted
  double hair[2], hema[2], hland[2], hlift[2], hplant[2], hheld[2], hup[2], hdist[2], hadv[2]; int last_hand;          // crawl: time each hand has been off the floor, running stroke score
  double hcred, pcred, comz, tpk[2];               // credited heights, last centre-of-mass height, peak thigh lift of the swing
  double strength_ep, lim[MAXA];                   // lim: this moment's peak torque of each motor at rest
  double pwr;                                      // running positive joint power, W per kg
  // scripted player
  int mode, phase, run;
  double timer, vx, vy, cap, offset;
  // disturbance and assist
  int push_left, next_push;
  double push[3];
  double level, level_chr, level_ep;               // harness level for random settings, for its own character, and for this episode
  int is_chr;
  int test_ep;
  // trackers
  int t, max_t, start_fallen, was_up, falls, last_td;
  double vbar, air[2], kpk[2], contact_t[2], kema[2];  // kema: running swing-knee score of each leg, 0..1
  double up_tail, down_since, tuck, crowd, walkin;
  int t_td;                                        // when a foot last landed after a swing
  int bad;
  double limp_flex;
  double feeble, arm0[2], spine, slack, stun_s, stun, held, pk[2], pk_t[2], strong;  // tone: own arm strengths, spine stiffness, slackness of the arms, length and rest of a knock-out; grab: hands on the player, furthest reach of each since its last pull
  int tall, bent;
  double hpush, hmove[2], hlast[2][3];             // hardest push of the hands lately; how fast each hand moves on him
  double stoop, lean_m, side_m, side_t;                   // averages of lean and side slump over a second, and the slump asked for
  double wpos, comv, over[2], wscale, extm[2];    // positive joint work of this control step (J, every physics step), last centre-of-mass climb, time both feet were loaded before each lift-off, slow average of each arm's reach
  double st[NS];
  // terrain
  int tkind, tnear[MAXT], ntnear; double D, tlev, gz, gp, gh[2], gf[2], gl[2], rough, scan[NSCAN], sole[NFEEL], tprog, task, tevent, gmax, trecyc, wall, tl[6];  // tl: difficulty of each kind of ground, each at its own pace
 
  double tp[MAXT][3], tq[MAXT][4], tn[MAXT][9], tv[MAXT], tgoal[MAXT], ttilt[MAXT][2]; int tloose[MAXT];
  double pd_scale, touch_scale, touch_noise; int dr_dirty;
} Env;

typedef struct Pool Pool;
struct Pool {
  int n, nt, nbody;
  Body** bodies;
  Env* env;
  double P[NP];
  // step buffers
  const float* act;
  float *obs, *priv, *rew, *tobs, *tpriv;
  uint8_t* done;
  int job;
  atomic_int next;
  atomic_int active;
  int stop;
  uint64_t gen;
  pthread_mutex_t mu;
  pthread_cond_t cv, cv_done;
  pthread_t* th;
};

// ---------------------------------------------------------------- rng
static inline uint64_t rotl(uint64_t x, int k) { return (x << k) | (x >> (64 - k)); }
static uint64_t rnext(Env* e) {
  uint64_t* s = e->s;
  const uint64_t r = rotl(s[1] * 5, 7) * 9, t = s[1] << 17;
  s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = rotl(s[3], 45);
  return r;
}
static double ru(Env* e) { return (double)(rnext(e) >> 11) * (1.0 / 9007199254740992.0); }
static double rr(Env* e, double a, double b) { return a + (b - a) * ru(e); }
static double rn(Env* e) { return sqrt(-2.0 * log(1.0 - ru(e))) * cos(2 * M_PI * ru(e)); }
static void rseed(Env* e, uint64_t x) {
  for (int i = 0; i < 4; i++) {
    uint64_t z = (x += 0x9e3779b97f4a7c15ULL);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
    e->s[i] = z ^ (z >> 31);
  }
}

// ---------------------------------------------------------------- body setup
static int nid(const mjModel* m, int type, const char* fmt, char s) {
  char b[64];
  snprintf(b, sizeof b, fmt, s);
  return mj_name2id(m, type, b);
}
static int sens(const mjModel* m, const char* fmt, char s) {
  int i = nid(m, mjOBJ_SENSOR, fmt, s);
  return i < 0 ? -1 : m->sensor_adr[i];
}

static Body* body_new(const char* path) {
  Body* b = calloc(1, sizeof(Body));
  char err[500] = "";
  mjModel* m = mj_loadModel(path, NULL);
  if (!m) { fprintf(stderr, "zenv: cannot load %s %s\n", path, err); return NULL; }
  b->m = m;
  b->nact = (int)m->nu - 2;
  b->ntouch = (int)m->nsensordata;
  for (int i = 0; i < MAXT; i++) {
    char nm[8]; snprintf(nm, sizeof nm, "t%d", i);
    int g_ = mj_name2id(m, mjOBJ_GEOM, nm); if (g_ < 0) break;
    b->tgeom[i] = g_; b->tmoc[i] = m->body_mocapid[m->geom_bodyid[g_]]; mju_copy3(b->tsz[i], m->geom_size + 3 * g_); b->nt = i + 1;
  }
  b->nobs = 18 + 3 * b->nact + b->ntouch + NCTX + (b->nt ? NSCAN + NFEEL : 0);
  b->pelvis = mj_name2id(m, mjOBJ_BODY, "pelvis");
  b->player = mj_name2id(m, mjOBJ_BODY, "player");
  b->chest = mj_name2id(m, mjOBJ_BODY, "chest");
  b->head = mj_name2id(m, mjOBJ_BODY, "head");
  b->head_site = mj_name2id(m, mjOBJ_SITE, "head_ref");
  b->floor = mj_name2id(m, mjOBJ_GEOM, "floor");
  b->head_geom = mj_name2id(m, mjOBJ_GEOM, "head");
  int root = mj_name2id(m, mjOBJ_JOINT, "root"), jx = mj_name2id(m, mjOBJ_JOINT, "player_x"), jy = mj_name2id(m, mjOBJ_JOINT, "player_y");
  b->rq = m->jnt_qposadr[root]; b->rv = m->jnt_dofadr[root];
  b->pxq = m->jnt_qposadr[jx]; b->pyq = m->jnt_qposadr[jy];
  b->pxv = m->jnt_dofadr[jx]; b->pyv = m->jnt_dofadr[jy];
  b->apx = mj_name2id(m, mjOBJ_ACTUATOR, "a_player_x"); b->apy = mj_name2id(m, mjOBJ_ACTUATOR, "a_player_y");
  for (int i = 0; i < b->nact; i++) {
    int j = m->actuator_trnid[2 * i];
    b->jq[i] = m->jnt_qposadr[j]; b->jv[i] = m->jnt_dofadr[j];
    b->lo[i] = m->jnt_range[2 * j]; b->hi[i] = m->jnt_range[2 * j + 1];
    b->scale[i] = fmax(fabs(b->lo[i]), fabs(b->hi[i]));
    b->force0[2 * i] = m->actuator_forcerange[2 * i]; b->force0[2 * i + 1] = m->actuator_forcerange[2 * i + 1];
    const char* n = mj_id2name(m, mjOBJ_ACTUATOR, i);
    b->limb[i] = -1;
    b->wmax[i] = m->nuser_actuator > 0 ? m->actuator_user[i * m->nuser_actuator] : 0;
    if (strstr(n, "neck")) b->limb[i] = 4;
    b->flexor[i] = strstr(n, "_hip_y") != NULL || strstr(n, "_knee") != NULL; b->lumbar[i] = strstr(n, "lumbar_y") ? 2 : strstr(n, "lumbar_x") ? 3 : strstr(n, "lumbar") != NULL;
    if (n[2] == 'l' && n[3] == '_') b->limb[i] = (strstr(n, "shoulder") || strstr(n, "elbow") || strstr(n, "wrist")) ? 0 : 2;
    if (n[2] == 'r' && n[3] == '_') b->limb[i] = (strstr(n, "shoulder") || strstr(n, "elbow") || strstr(n, "wrist")) ? 1 : 3;
    if (b->limb[i] >= 0) b->has_limb[b->limb[i]] = 1;
  }
  mjData* d = mj_makeData(m);
  mj_forward(m, d);
  for (int k = 0; k < 2; k++) {
    char s = "lr"[k];
    int kn = nid(m, mjOBJ_ACTUATOR, "a_%c_knee", s);
    if (kn >= 0) {
      Leg* g = &b->leg[b->nleg++];
      g->side = k; g->knee = kn;
      g->hipy = nid(m, mjOBJ_ACTUATOR, "a_%c_hip_y", s); g->hipx = nid(m, mjOBJ_ACTUATOR, "a_%c_hip_x", s);
      g->hipz = nid(m, mjOBJ_ACTUATOR, "a_%c_hip_z", s); g->anky = nid(m, mjOBJ_ACTUATOR, "a_%c_ankle_y", s);
      g->heel = sens(m, "s_%c_heel", s); g->toe = sens(m, "s_%c_toe", s); g->kneeS = sens(m, "s_%c_knee", s);
      g->heel_site = nid(m, mjOBJ_SITE, "%c_heel_touch", s); g->toe_site = nid(m, mjOBJ_SITE, "%c_toe_touch", s);
      b->sole0[b->nleg - 1] = fmin(d->site_xpos[3 * g->heel_site + 2], d->site_xpos[3 * g->toe_site + 2]);
      g->foot = nid(m, mjOBJ_BODY, "%c_foot", s); g->thigh = nid(m, mjOBJ_BODY, "%c_thigh", s);
      b->hip_w += fabs(m->body_pos[3 * g->thigh + 1]);
    }
    int hs = nid(m, mjOBJ_SITE, "%c_hand_touch", s);
    if (hs >= 0) {
      Arm* a = &b->arm[b->narm++];
      a->side = k; a->hand_s = sens(m, "s_%c_hand", s); a->hand_site = hs; a->upper = nid(m, mjOBJ_BODY, "%c_upper_arm", s);
      a->fore = nid(m, mjOBJ_BODY, "%c_forearm", s); a->elbow = nid(m, mjOBJ_ACTUATOR, "a_%c_elbow", s);
      double v[3];
      mju_sub3(v, d->site_xpos + 3 * hs, d->xpos + 3 * a->upper);
      a->len = mju_norm3(v);
    }
  }
  b->necky = mj_name2id(m, mjOBJ_ACTUATOR, "a_neck_y"); b->neckx = mj_name2id(m, mjOBJ_ACTUATOR, "a_neck_x");
  b->s_pelvis = sens(m, "s_pelvis", 0); b->s_chest = sens(m, "s_chest", 0);
  b->mass = m->body_subtreemass[b->pelvis]; b->weight = b->mass * 9.81;
  b->head_rest = d->site_xpos[3 * b->head_site + 2];
  b->pel_rest = m->qpos0[b->rq + 2];
  b->crawler = b->nleg == 0;
  b->scan_k = b->crawler ? 0.8 : clampd(b->pel_rest, 0.55, 1.5);
  if (b->nleg == 2) { const mjtNum *hp = d->xpos + 3 * b->head, *lt = d->xpos + 3 * b->leg[0].thigh, *rt = d->xpos + 3 * b->leg[1].thigh; b->line0 = atan2(hp[0] - 0.5 * (lt[0] + rt[0]), hp[2] - 0.5 * (lt[2] + rt[2])); }
  b->player_z = m->site_pos[3 * mj_name2id(m, mjOBJ_SITE, "player_ref") + 2];
  int g = mj_name2id(m, mjOBJ_GEOM, "abdomen");
  b->touch_r = fmax(0.75, m->geom_size[3 * g] + 0.42);
  b->body_r = 0.22 + m->geom_size[3 * g] + fmax(m->geom_pos[3 * g], 0) + 0.02;
  b->floor_fric = m->geom_friction[3 * b->floor];
  mj_deleteData(d);
  return b;
}

// ---------------------------------------------------------------- shared conventions (twins of core.py / sim.ts)
static void pelvis_R(const Env* e, double R[9]) { mju_quat2Mat(R, e->d->qpos + e->b->rq + 3); }

// ---------------------------------------------------------------- terrain
// The ground is the floor plus tilted boxes sunk into it. Everything that asks "how high" goes through ground(); the page and the game answer the same question.
static double box_top(const Env* e, int i, double x, double y) {
  const double *c = e->tp[i], *R = e->tn[i], *s = e->b->tsz[i];
  double ox = c[0] + R[2] * s[2], oy = c[1] + R[5] * s[2], oz = c[2] + R[8] * s[2], X = x - ox, Y = y - oy, Z = -(R[2] * X + R[5] * Y) / R[8];
  if (fabs(R[0] * X + R[3] * Y + R[6] * Z) > s[0] || fabs(R[1] * X + R[4] * Y + R[7] * Z) > s[1]) return 0;
  return oz + Z;
}
static double ground(const Env* e, double x, double y) {
  double h = 0;
  for (int k = 0; k < e->ntnear; k++) h = fmax(h, box_top(e, e->tnear[k], x, y));
  return h;
}
static void t_apply(Env* e, int i) {
  mju_quat2Mat(e->tn[i], e->tq[i]);
  int k = e->b->tmoc[i]; mju_copy3(e->d->mocap_pos + 3 * k, e->tp[i]); mju_copy4(e->d->mocap_quat + 4 * k, e->tq[i]);
}
static void t_turn(Env* e, int i, double yaw, double tx, double ty) {
  double a[4] = {cos(yaw / 2), 0, 0, sin(yaw / 2)}, t = hypot(tx, ty), q[4] = {1, 0, 0, 0};
  if (t > 1e-6) { q[0] = cos(t / 2); q[1] = tx / t * sin(t / 2); q[2] = ty / t * sin(t / 2); }
  mju_mulQuat(e->tq[i], q, a);
}
// Which pieces can matter this step: near the zombie, or under the player.
static void t_near(Env* e) {
  const Body* b = e->b; const mjtNum* q = e->d->qpos; e->ntnear = 0;
  for (int i = 0; i < b->nt; i++) {
    double r = hypot(b->tsz[i][0], b->tsz[i][1]), z = hypot(e->tp[i][0] - q[b->rq], e->tp[i][1] - q[b->rq + 1]), y = hypot(e->tp[i][0] - q[b->pxq], e->tp[i][1] - q[b->pyq]);
    if (e->tp[i][2] > -b->tsz[i][2] - 0.2 && (z < r + 2.2 * fmax(b->scan_k, 1) || y < r + 0.3)) e->tnear[e->ntnear++] = i;
  }
}
// Kinds: 0 flat, 1 broken slabs, 2 blocks and steps, 3 a mound of rubble, 4 barriers across the way, 5 all of it.  Heights go with the body's legs and the difficulty.
static void t_place(Env* e, const double* P, int i, double x, double y, double way) {
  Body* b = e->b; const double* s = b->tsz[i]; int bar = s[1] > 3 * s[0], kind = e->tkind == 5 ? 1 + (int)(ru(e) * 4) : e->tkind;
  double leg = b->crawler ? 0.38 : b->pel_rest, top = P[P_t_high] * leg * e->D, h, tilt = P[P_t_tilt] * e->D;
  if (kind == 1) h = rr(e, 0.1, 0.45) * top; else if (kind == 2) { h = rr(e, 0.15, 1.0) * top; tilt *= 0.15; } else if (kind == 3) h = rr(e, 0.4, 1.0) * top; else { h = bar ? rr(e, 0.5, 1.0) * top : rr(e, 0.05, 0.3) * top; tilt *= 0.4; }
  if (kind != 4 && bar) h *= 0.6;
  double yaw = bar && kind == 4 ? way + rr(e, -0.35, 0.35) : kind == 2 ? way + (int)(ru(e) * 4) * M_PI / 2 + rr(e, -0.1, 0.1) : rr(e, -M_PI, M_PI);
  tilt = fmin(tilt, 0.9 * h / fmax(s[0], s[1]) + 0.03);
  e->ttilt[i][0] = rr(e, -tilt, tilt); e->ttilt[i][1] = rr(e, -tilt, tilt);
  t_turn(e, i, yaw, e->ttilt[i][0], e->ttilt[i][1]);
  e->tp[i][0] = x; e->tp[i][1] = y; e->tp[i][2] = h - s[2]; e->tv[i] = 0; e->tgoal[i] = e->tp[i][2]; e->tloose[i] = ru(e) < P[P_t_loose];
  t_apply(e, i);
}
static void t_hide(Env* e, int i) { e->tp[i][0] = 40 + i; e->tp[i][1] = 40; e->tp[i][2] = -3; e->tv[i] = 0; e->tloose[i] = 0; t_turn(e, i, 0, 0, 0); t_apply(e, i); }
static void t_reset(Env* e, const double* P) {
  Body* b = e->b; if (!b->nt) { e->ntnear = 0; e->D = 0; return; }
  const mjtNum* q = e->d->qpos; double zx = q[b->rq], zy = q[b->rq + 1], px = q[b->pxq], py = q[b->pyq], way = atan2(py - zy, px - zx), len = hypot(px - zx, py - zy);
  e->tkind = ru(e) < P[P_t_flat] ? 0 : P[P_t_kind] > 0 ? (int)P[P_t_kind] : ru(e) < P[P_t_tough] ? (ru(e) < 0.55 ? 2 : 4) : 1 + (int)(ru(e) * 5); e->D = e->tkind ? e->tl[e->tkind] * rr(e, 0.35, 1.0) : 0;
  double mx = zx + cos(way) * fmin(rr(e, 1.4, 2.6), 0.6 * len + 0.6), my = zy + sin(way) * fmin(rr(e, 1.4, 2.6), 0.6 * len + 0.6);
  int nbar = 0;
  for (int i = 0; i < b->nt; i++) {
    int bar = b->tsz[i][1] > 3 * b->tsz[i][0];
    if (!e->tkind || e->D < 0.02) { t_hide(e, i); continue; }
    if (e->tkind == 3) {  // highest in the middle
      double r = 1.5 * sqrt(ru(e)), a = rr(e, 0, 2 * M_PI), D = e->D; e->D *= 1.15 - 0.6 * r; t_place(e, P, i, mx + r * cos(a), my + r * sin(a), way); e->D = D;
    } else if (bar && e->tkind == 4) { double at = 0.9 + 1.5 * nbar++; t_place(e, P, i, zx + cos(way) * at + rr(e, -0.3, 0.3), zy + sin(way) * at + rr(e, -0.3, 0.3), way); }
    else { double f = rr(e, -1.0, 4.5), l = rr(e, -1.6, 1.6); t_place(e, P, i, zx + cos(way) * f - sin(way) * l, zy + sin(way) * f + cos(way) * l, way); }
  }
  e->tevent = rr(e, 0.5, 4); e->trecyc = 0; e->gmax = 0;
}
// Pieces left behind come round again ahead, never close to either of them; now and then one gives way, tips or heaves up.
static void t_step(Env* e, const double* P) {
  Body* b = e->b; if (!b->nt) return;
  const mjtNum* q = e->d->qpos; double zx = q[b->rq], zy = q[b->rq + 1], px = q[b->pxq], py = q[b->pyq], way = atan2(py - zy, px - zx);
  if (e->D > 0.02) {
    if (P[P_t_recycle] > 0 && (e->trecyc -= DT_CTRL) < 0) {
      e->trecyc = 0.12; int i = (int)(ru(e) * b->nt); double r = hypot(b->tsz[i][0], b->tsz[i][1]), ox = e->tp[i][0] - zx, oy = e->tp[i][1] - zy;
      if (hypot(ox, oy) > r + 1.6 && ox * cos(way) + oy * sin(way) < -0.3 && hypot(e->tp[i][0] - px, e->tp[i][1] - py) > r + 0.6) {
        double f = rr(e, 1.6, 4.2) + r, l = rr(e, -1.4, 1.4), x = zx + cos(way) * f - sin(way) * l, y = zy + sin(way) * f + cos(way) * l;
        if (hypot(x - px, y - py) > r + 0.5) t_place(e, P, i, x, y, way);
      }
    }
    if ((e->tevent -= DT_CTRL) < 0) {
      e->tevent = -log(1 - 0.999 * ru(e)) / fmax(P[P_t_event], 1e-3);
      if (e->ntnear) {
        int i = e->tnear[(int)(ru(e) * e->ntnear)]; double top = e->tp[i][2] + b->tsz[i][2];
        if (ru(e) < 0.65) { e->tgoal[i] = e->tp[i][2] - rr(e, 0.4, 1.0) * fmax(top, 0); e->tv[i] = rr(e, 0.3, 2.0); }
        else { e->tgoal[i] = e->tp[i][2] + rr(e, 0.1, 0.4) * P[P_t_high] * b->pel_rest * e->D; e->tv[i] = rr(e, 0.1, 0.5); }
      }
    }
    // stood on, a loose piece sinks and tips a little toward the load
    for (int c = 0; c < e->d->ncon; c++) {
      int g1 = e->d->contact[c].geom1, g2 = e->d->contact[c].geom2, t = g1 >= b->tgeom[0] && g1 <= b->tgeom[b->nt - 1] ? g1 : g2;
      if (t < b->tgeom[0] || t > b->tgeom[b->nt - 1]) continue;
      int i = t - b->tgeom[0]; if (!e->tloose[i] || e->tv[i] > 0) continue;
      double f[6]; mj_contactForce(e->m, e->d, c, f); if (f[0] < 0.25 * b->weight) continue;
      e->tloose[i] = 0; e->tgoal[i] = e->tp[i][2] - rr(e, 0.15, 0.6) * fmax(e->tp[i][2] + b->tsz[i][2], 0); e->tv[i] = rr(e, 0.2, 0.9);
    }
    for (int i = 0; i < b->nt; i++) if (e->tv[i] > 0) {
      double dz = e->tgoal[i] - e->tp[i][2], st = e->tv[i] * DT_CTRL;
      if (fabs(dz) <= st) { e->tp[i][2] = e->tgoal[i]; e->tv[i] = 0; } else e->tp[i][2] += dz > 0 ? st : -st;
      double tw[4] = {1, 0.15 * st * (i % 3 - 1), 0.15 * st * (i / 3 % 3 - 1), 0}, qn[4]; mju_mulQuat(qn, tw, e->tq[i]); mju_normalize4(qn); mju_copy4(e->tq[i], qn);
      t_apply(e, i);
    }
  }
}
static double ground5(const Env* e, double x, double y, double r) { return 0.2 * (ground(e, x, y) + ground(e, x + r, y) + ground(e, x - r, y) + ground(e, x, y + r) + ground(e, x, y - r)); }
// Once per control step, after the physics: the height reference under it (first: no smoothing), under the player, hands and feet, and the felt heights ahead.
static void t_sense(Env* e, const double* P, int first) {
  Body* b = e->b; if (!b->nt) return;
  mjData* d = e->d; const mjtNum* q = d->qpos; t_near(e);
  double x = q[b->rq], y = q[b->rq + 1], dx = q[b->pxq] - x, dy = q[b->pyq] - y, n = fmax(hypot(dx, dy), 1e-6), g = ground5(e, x, y, 0.15), gp = ground5(e, q[b->pxq], q[b->pyq], 0.15), hi = 0; dx /= n; dy /= n;
  e->gz += (g - e->gz) * (first ? 1 : 0.2); e->gp += (gp - e->gp) * (first ? 1 : 0.15); e->gmax = fmax(e->gmax, e->gz);
  e->m->body_pos[3 * b->player + 2] = b->m->body_pos[3 * b->player + 2] + e->gp;
  for (int k = 0; k < b->narm; k++) { const mjtNum* h = d->site_xpos + 3 * b->arm[k].hand_site; e->gh[k] = ground(e, h[0], h[1]); }
  for (int k = 0; k < b->nleg; k++) {
    const mjtNum* f = d->xpos + 3 * b->leg[k].foot; e->gf[k] = ground(e, f[0], f[1]); double m_ = e->gf[k];
    for (int i = 1; i < 5; i++) m_ = fmax(m_, ground(e, f[0] + 0.12 * i * dx, f[1] + 0.12 * i * dy));
    e->gl[k] = m_;  // what this foot has to clear next
  }
  static const double SX[SCANX] = {-0.35, 0, 0.2, 0.4, 0.62, 0.9, 1.25}, SY[SCANY] = {-0.45, -0.2, 0, 0.2, 0.45};
  for (int i = 0; i < SCANX; i++) for (int j = 0; j < SCANY; j++) {
    double u = SX[i] * b->scan_k, v = SY[j] * b->scan_k, h = ground(e, x + u * dx - v * dy, y + u * dy + v * dx) - e->gz;
    if (i > 0 && i < 5) hi = fmax(hi, fabs(h));
    e->scan[i * SCANY + j] = h + (e->D > 0.02 ? P[P_t_noise] * rn(e) : 0);
  }
  e->rough = clampd(hi / (0.12 * b->scan_k), 0, 1);
  for (int k = 0; k < 2; k++) {
    int id = b->crawler ? (k < b->narm ? b->arm[k].hand_site : -1) : k < b->nleg ? b->leg[k].foot : -1; const mjtNum* f = id < 0 ? NULL : (b->crawler ? d->site_xpos : d->xpos) + 3 * id;
    for (int j = 0; j < 8; j++) {
      if (!f) { e->sole[8 * k + j] = 0; continue; }
      double u = (0.12 * (j / 2)) * b->scan_k, v = (j % 2 ? 0.07 : -0.07) * b->scan_k;
      e->sole[8 * k + j] = ground(e, f[0] + u * dx - v * dy, f[1] + u * dy + v * dx) - e->gz + (e->D > 0.02 ? 0.5 * P[P_t_noise] * rn(e) : 0);
    }
  }
  double tall = 0; for (int i = 2; i < 5; i++) for (int j = 1; j < 4; j++) tall = fmax(tall, e->scan[i * SCANY + j]);
  tall = fmax(tall, g - e->gz);  // half way up counts too
  double now = clampd((tall / (b->crawler ? 0.38 : b->pel_rest) - 0.18) / 0.2, 0, 1);
  e->wall = first ? now : fmax(now, e->wall - DT_CTRL / 1.0);  // and for a second after
}
static int is_ground(const Body* b, int g) { return g == b->floor || (b->nt && g >= b->tgeom[0] && g <= b->tgeom[b->nt - 1]); }

static void observe(Env* e, float* o) {
  const Body* b = e->b;
  const mjtNum *q = e->d->qpos, *v = e->d->qvel, *s = e->d->sensordata;
  double R[9], buf[256];
  pelvis_R(e, R);
  int i = 0;
#define TL(x, y, z, k) (R[k] * (x) + R[3 + k] * (y) + R[6 + k] * (z))
  for (int k = 0; k < 3; k++) buf[i++] = -R[6 + k];
  buf[i++] = q[b->rq + 2] - e->gz;
  for (int k = 0; k < 3; k++) buf[i++] = TL(v[b->rv], v[b->rv + 1], v[b->rv + 2], k);
  for (int k = 0; k < 3; k++) buf[i++] = v[b->rv + 3 + k] * 0.25;
  for (int k = 0; k < b->nact; k++) buf[i++] = q[b->jq[k]];
  for (int k = 0; k < b->nact; k++) buf[i++] = v[b->jv[k]] * 0.1;
  for (int k = 0; k < b->nact; k++) buf[i++] = e->prev[k];
  for (int k = 0; k < b->ntouch; k++) {
    double tk = s[k] / b->weight;
    if (e->touch_noise > 0 || e->touch_scale != 1.0) tk = clampd(tk * e->touch_scale + (e->touch_noise > 0 ? e->touch_noise * rn(e) : 0.0), 0.0, 3.0);
    buf[i++] = fmin(tk, 3.0);
  }
  double tx = q[b->pxq] - q[b->rq], ty = q[b->pyq] - q[b->rq + 1], tz = b->player_z + e->gp - q[b->rq + 2];
  double hd = hypot(tx, ty), nrm = fmax(sqrt(tx * tx + ty * ty + tz * tz), 1e-6);
  for (int k = 0; k < 3; k++) buf[i++] = TL(tx / nrm, ty / nrm, tz / nrm, k);
  buf[i++] = clampd(hd - 0.45, 0, 8) / 8;
  double rx = v[b->pxv] - v[b->rv], ry = v[b->pyv] - v[b->rv + 1], rz = -v[b->rv + 2];
  for (int k = 0; k < 3; k++) buf[i++] = TL(rx, ry, rz, k) * 0.3;
  buf[i++] = e->speed_cmd;
  for (int k = 0; k < NCTX; k++) buf[i++] = e->ctx[k];
  if (b->nt) { for (int k = 0; k < NSCAN; k++) buf[i++] = clampd(e->scan[k], -1, 1) * 2; for (int k = 0; k < NFEEL; k++) buf[i++] = clampd(e->sole[k], -1, 1) * 4; }
  for (int k = 0; k < i; k++) o[k] = (float)clampd(buf[k], -10, 10);
}

static void apply_strength(Env* e, double global) {
  Body* b = e->b;
  for (int i = 0; i < b->nact; i++) e->lim[i] = b->force0[2 * i + 1] * global * (b->limb[i] >= 0 ? e->ctx[b->limb[i]] : 1.0);
}
// Dead weight. Twin of Lab.tone (core.py) and Sim.tone (sim.ts); once per control interval, just before the controller looks.
// A fall knocks the strength out of it for a while. On its feet the spine is loose, and the arms hang dead until the player is near. On the floor both are as before, so it can get up.
static void tone(Env* e) {
  Body* b = e->b;
  if (!b->nleg || (e->spine >= 1 && e->slack <= 0 && e->stun_s <= 0 && e->feeble == 0)) return;
  const mjtNum* q = e->d->qpos;
  double h = (e->d->site_xpos[3 * b->head_site + 2] - e->gz) / b->head_rest, p = (q[b->rq + 2] - e->gz) / b->pel_rest, stand = clampd((p - 0.7) / 0.15, 0, 1);
  if (e->stun > 0) e->stun = fmax(e->stun - DT_CTRL, 0);
  if (h > 0.8 && p > 0.8) e->tall = 1;
  else if (e->tall && h < 0.5) { e->tall = 0; if (e->stun_s > 0) e->stun = 0.8 + e->stun_s * (0.7 + 1.3 * (1 - e->ctx[7])); }
  double g = e->stun <= 0 ? 1 : e->stun >= 0.8 ? 0.08 : 1 - 0.92 * e->stun / 0.8;
  double far = clampd((hypot(q[b->pxq] - q[b->rq], q[b->pyq] - q[b->rq + 1]) - 1.3) / 0.6, 0, 1) * stand, k = 1 - (1 - e->spine) * stand;
  for (int i = 0; i < 2; i++) e->ctx[i] = e->arm0[i] * (1 - e->slack * far);
  e->strong = g;
  apply_strength(e, e->strength_ep * g);
  // Muscle is weakest folded up short: near the floor the legs and the back have less to give, so the arms have to help it up.
  if (e->feeble != 0) for (int i = 0; i < b->nact; i++) if (b->limb[i] == 2 || b->limb[i] == 3 || b->limb[i] == -1) e->lim[i] *= 1 - e->feeble * (1 - stand);
  // The spine has also set bent: forward by stoop, to the left by side_t (rad). A constant pull in the motor's own spring, in the same proportion as its stiffness.
  for (int i = 0; i < b->nact; i++) if (b->lumbar[i]) {
    double kp = b->m->actuator_gainprm[mjNGAIN * i] * e->pd_scale;
    e->m->actuator_biasprm[mjNBIAS * i] = kp * k * stand * (b->lumbar[i] == 2 ? e->stoop : b->lumbar[i] == 3 && e->bent ? -e->side_t : 0);
    e->m->actuator_gainprm[mjNGAIN * i] = kp * k;
    for (int j = 1; j < 3; j++) e->m->actuator_biasprm[mjNBIAS * i + j] = b->m->actuator_biasprm[mjNBIAS * i + j] * e->pd_scale * k;
  }
}
// Muscle: full torque when still or lengthening, falling in a straight line to nothing at wmax while shortening.
// Twin of Lab.muscle_limits (core.py) and Sim.muscleLimits (sim.ts); runs before every physics step.
static void muscle_limits(Env* e) {
  Body* b = e->b;
  // The stiff leg of a stroke: tone comes with standing on it. Down on the floor, below 0.7 of its rest height, the leg folds as before, so getting up is not touched.
  double stiff = e->limp_flex * clampd(((e->d->qpos[b->rq + 2] - e->gz) / b->pel_rest - 0.7) / 0.15, 0, 1);
  for (int i = 0; i < b->nact; i++) {
    double w = b->wmax[i] > 0 ? e->d->qvel[b->jv[i]] / (b->wmax[i] * (b->limb[i] == 4 ? 1 : e->wscale)) : 0;
    e->m->actuator_forcerange[2 * i] = -e->lim[i] * (w < 0 ? fmax(1 + w, 0) : 1);
    // The weaker leg folds and swings slowly, but pushes at normal speed. Measured against the other leg (limbs 2 and 3): with two poor legs both stiff he could not walk at all.
    if (w > 0 && b->flexor[i]) w /= fmax(1 - stiff * fmax(e->ctx[b->limb[i] ^ 1] - e->ctx[b->limb[i]], 0), 0.2);
    e->m->actuator_forcerange[2 * i + 1] = e->lim[i] * (w > 0 ? fmax(1 - w, 0) : 1);
  }
}

static void set_ctrl(Env* e) {
  Body* b = e->b;
  for (int i = 0; i < b->nact; i++) e->d->ctrl[i] = clampd(e->prev[i] * b->scale[i], b->lo[i], b->hi[i]);
}

static void phys(Env* e, int n, double vx, double vy, double cap) {
  Body* b = e->b;
  for (int s = 0; s < n; s++) {
    double fx = 500.0 * (vx - e->d->qvel[b->pxv]), fy = 500.0 * (vy - e->d->qvel[b->pyv]), f = hypot(fx, fy);
    if (f > cap) { fx *= cap / f; fy *= cap / f; }
    e->d->ctrl[b->apx] = fx; e->d->ctrl[b->apy] = fy;
    muscle_limits(e);
    mj_step(e->m, e->d);
    for (int i = 0; i < b->nact; i++) e->wpos += fmax(e->d->actuator_force[i] * e->d->qvel[b->jv[i]], 0) * e->m->opt.timestep;
  }
}

// ---------------------------------------------------------------- scripted player
enum { M_STILL, M_WANDER, M_FLEE, M_CIRCLE, M_CHARGE, M_CROWD };
enum { PH_IDLE, PH_RUN, PH_ATTACK, PH_PRESS, PH_RETREAT, PH_CROWD };
#define WALK_V 1.6
#define RUN_V 4.5
#define WALK_F 320.0
#define RUN_F 650.0
static void bot_reset(Env* e, int charge) {
  double u = ru(e);
  if (charge && u < 0.5) e->mode = M_CHARGE;
  else { u = ru(e); e->mode = u < 0.35 ? M_STILL : u < 0.6 ? M_WANDER : u < 0.85 ? M_FLEE : M_CIRCLE; }
  e->phase = PH_IDLE; e->vx = e->vy = 0; e->cap = WALK_F; e->offset = 0; e->run = 0;
  e->timer = e->mode == M_CHARGE ? rr(e, 0.0, 5.0) : 0;
}
static void bot_update(Env* e, double zx, double zy, int touching) {
  Body* b = e->b;
  double px = e->d->qpos[b->pxq], py = e->d->qpos[b->pyq], tx = zx - px, ty = zy - py, dist = hypot(tx, ty) + 1e-9;
  e->timer -= DT_CTRL;
  switch (e->mode) {
    case M_STILL: e->vx = e->vy = 0; break;
    case M_CROWD:  // stands against the fallen body, now and then leaning into it, then loses interest
      if (e->phase == PH_IDLE) { e->phase = PH_CROWD; e->timer = rr(e, 3, 10); e->offset = ru(e) < 0.3 ? rr(e, 0.1, 0.4) : 0; e->cap = WALK_F; }
      e->vx = e->offset * tx / dist; e->vy = e->offset * ty / dist;
      if (e->timer <= 0) { e->mode = ru(e) < 0.5 ? M_FLEE : M_WANDER; e->phase = PH_IDLE; e->timer = 0; }
      break;
    case M_WANDER:
      if (e->timer <= 0) {
        e->timer = rr(e, 1, 3);
        double a = rr(e, 0, 2 * M_PI), s = rr(e, 0, WALK_V);
        e->vx = s * cos(a); e->vy = s * sin(a); e->cap = WALK_F;
      }
      break;
    case M_CIRCLE:  // strafe round the zombie, changing direction
      if (e->timer <= 0) { e->timer = rr(e, 1.5, 4); e->offset = (ru(e) < 0.5 ? -1 : 1) * rr(e, 0.5, 2.0); }
      e->cap = WALK_F;
      e->vx = -ty / dist * e->offset + tx / dist * 0.4 * (dist - 2.5); e->vy = tx / dist * e->offset + ty / dist * 0.4 * (dist - 2.5);
      break;
    case M_FLEE:
      if (e->phase == PH_IDLE && dist < b->touch_r + 0.25 && e->timer <= 0) {
        e->phase = PH_RUN; e->timer = rr(e, 1.0, 2.5);
        double a = atan2(-ty, -tx) + rr(e, -1.2, 1.2), s = rr(e, 2.0, RUN_V);
        e->vx = s * cos(a); e->vy = s * sin(a); e->cap = RUN_F;
      } else if (e->phase == PH_RUN && e->timer <= 0) { e->phase = PH_IDLE; e->vx = e->vy = 0; e->timer = rr(e, 0, 3); }
      break;
    case M_CHARGE:
      if (e->phase == PH_IDLE && e->timer <= 0) { e->phase = PH_ATTACK; e->run = ru(e) >= e->walkin; e->offset = rr(e, -0.35, 0.35); e->timer = 6; }
      else if (e->phase == PH_ATTACK) {
        double sp = e->run ? RUN_V : WALK_V, k = e->offset / fmax(dist, 1.0);
        e->cap = e->run ? RUN_F : WALK_F;
        double ax = tx / dist - k * ty / dist, ay = ty / dist + k * tx / dist, n = hypot(ax, ay);
        e->vx = sp * ax / n; e->vy = sp * ay / n;
        if (touching || e->timer <= 0) { e->phase = PH_PRESS; e->timer = e->run ? rr(e, 0.05, 0.5) : rr(e, 0.1, 0.9); }
      } else if (e->phase == PH_PRESS && e->timer <= 0 && ru(e) < e->crowd) { e->phase = PH_CROWD; e->timer = rr(e, 2, 7); e->vx = e->vy = 0;
      } else if ((e->phase == PH_PRESS || e->phase == PH_CROWD) && e->timer <= 0) {
        e->phase = PH_RETREAT; e->timer = rr(e, 0.8, 1.6);
        double a = atan2(-ty, -tx) + rr(e, -1.5, 1.5), s = rr(e, 1.5, RUN_V);
        e->vx = s * cos(a); e->vy = s * sin(a);
      } else if (e->phase == PH_RETREAT && e->timer <= 0) { e->phase = PH_IDLE; e->timer = rr(e, 2, 8); e->vx = e->vy = 0; }
      break;
  }
  if (fabs(px) > 9.5 || fabs(py) > 9.5) {
    double n = hypot(px, py), s = fmax(hypot(e->vx, e->vy), 1.0);
    e->vx = -px / n * s; e->vy = -py / n * s;
  }
}

// ---------------------------------------------------------------- reset
static double lowest_of(Env* e, int b1, int b2);
static double lowest_geom(Env* e) { return lowest_of(e, -1, -1); }
static double lowest_of(Env* e, int b1, int b2) {  // of the whole zombie, or of one or two of its bodies
  Body* b = e->b;
  const mjModel* m = e->m;
  double lo = 1e9;
  for (int g = 0; g < m->ngeom; g++) {
    if (m->body_rootid[m->geom_bodyid[g]] != b->pelvis || (b1 >= 0 && m->geom_bodyid[g] != b1 && m->geom_bodyid[g] != b2)) continue;
    const mjtNum *x = e->d->geom_xpos + 3 * g, *R = e->d->geom_xmat + 9 * g, *s = m->geom_size + 3 * g;
    double z = x[2];
    if (m->geom_type[g] == mjGEOM_CAPSULE) z -= fabs(R[8]) * s[1] + s[0];
    else if (m->geom_type[g] == mjGEOM_SPHERE) z -= s[0];
    else if (m->geom_type[g] == mjGEOM_BOX) z -= fabs(R[6]) * s[0] + fabs(R[7]) * s[1] + fabs(R[8]) * s[2];
    lo = fmin(lo, z);
  }
  return lo;
}

// Move the player in from 2 m until he all but touches the heap: he stands over what he has knocked down.
static void crowd_in(Env* e, double ang) {
  Body* b = e->b;
  const mjModel* m = e->m;
  mjtNum* q = e->d->qpos;
  double r = 0.3, cx = q[b->rq], cy = q[b->rq + 1], at = 2.0;
  for (int g = 0; g < m->ngeom; g++) if (m->geom_bodyid[g] == b->player && m->geom_contype[g]) { r = m->geom_size[3 * g]; break; }
  for (double t = 2.0; t > 0.2; t -= 0.04) {
    double x = cx + t * cos(ang), y = cy + t * sin(ang), gap = 1e9;
    for (int g = 0; g < m->ngeom; g++) {
      if (m->body_rootid[m->geom_bodyid[g]] != b->pelvis) continue;
      const mjtNum *c = e->d->geom_xpos + 3 * g, *R = e->d->geom_xmat + 9 * g, *s = m->geom_size + 3 * g;
      double hl = m->geom_type[g] == mjGEOM_CAPSULE ? s[1] : 0, rad = m->geom_type[g] == mjGEOM_BOX ? fmax(s[0], s[1]) : s[0];
      for (int k = -2; k <= 2; k++) gap = fmin(gap, hypot(c[0] + 0.5 * k * hl * R[2] - x, c[1] + 0.5 * k * hl * R[5] - y) - rad - r);
    }
    if (gap < 0.03) break;
    at = t;
  }
  q[b->pxq] = clampd(cx + at * cos(ang), -11, 11); q[b->pyq] = clampd(cy + at * sin(ang), -11, 11);
}

static void sample_traits(Env* e, const double* P) {
  Body* b = e->b;
  for (int k = 0; k < 4; k++) e->ctx[k] = b->has_limb[k] ? 1.0 : 0.0;
  e->ctx[4] = rr(e, P[P_neck_lo], P[P_neck_hi]) * rr(e, 0.5, 1.0);  // mostly floppy
  if (ru(e) < P[P_trait_p]) {
    int weak_leg = ru(e) < 0.5 ? 2 : 3;  // never both legs badly impaired at once
    for (int k = 0; k < 4; k++) {
      if (!b->has_limb[k] || ru(e) < 0.45) continue;
      double lo = k < 2 ? P[P_trait_min_arm] : P[P_trait_min_leg];
      if (k >= 2 && k != weak_leg) lo = fmax(lo, 0.7);
      e->ctx[k] = rr(e, lo, 1.0);
    }
  }
}
static void sample_style(Env* e, const double* P) {
  e->ctx[5] = rr(e, P[P_lean_lo], P[P_lean_hi]);
  e->ctx[6] = rr(e, P[P_reach_lo], P[P_reach_hi]);
  e->ctx[7] = rr(e, P[P_vig_lo], P[P_vig_hi]);
  e->spine = 1; e->slack = 0; e->stun_s = P[P_stun]; e->feeble = P[P_feeble]; e->side_t = 0; e->stoop = 0;
  if (P[P_tone] > 0) { e->spine = rr(e, P[P_spine_lo], 1); e->slack = ru(e) < 0.3 ? 0 : rr(e, 0.5, 1); e->stoop = P[P_stoop] * e->ctx[5] * rr(e, 0, 1.2); }
  e->arm0[0] = e->ctx[0]; e->arm0[1] = e->ctx[1];
}
// The speed request is the pursuit layer's intent. It may surge and pause (the browser does the same), never the body.
static void speed_request(Env* e) {
  if ((e->lurch_t -= DT_CTRL) > 0) return;
  if (e->lurch <= 0) { e->lurch_t = rr(e, 5, 12); e->speed_cmd = e->base_speed; return; }
  double u = ru(e), f;
  if (!e->going) { e->going = 1; f = rr(e, 1.0, 1.6); e->lurch_t = rr(e, 0.8, 3.0); }                             // off again with a lunge
  else if (u < 0.5 * e->lurch) { e->going = 0; e->speed_cmd = 0; e->lurch_t = rr(e, 1.0, 2.8); return; }           // forgets, stands and sways
  else if (u < 0.5 * e->lurch + 0.3) { f = rr(e, 0.35, 0.7); e->lurch_t = rr(e, 0.7, 2.5); }                      // drags
  else { f = rr(e, 1.0, 1.6); e->lurch_t = rr(e, 0.7, 2.5); }                                                       // surges
  e->speed_cmd = e->base_speed * (1 + e->lurch * (f - 1));
}

// 1 with the body's weight over its feet, 0 when it lies a hip height away from them
static double tucked(const Body* b, const mjData* d) {
  if (b->nleg < 1) return 0;
  double x = 0, y = 0;
  for (int k = 0; k < b->nleg; k++) { x += d->xpos[3 * b->leg[k].foot] / b->nleg; y += d->xpos[3 * b->leg[k].foot + 1] / b->nleg; }
  return 1 - clampd(hypot(d->subtree_com[3 * b->pelvis] - x, d->subtree_com[3 * b->pelvis + 1] - y) / b->pel_rest, 0, 1);
}

static void env_reset(Pool* p, Env* e) {
  const double* P = p->P;
  Body* b = e->b;
  mjModel* m = e->m;
  mjData* d = e->d;
  e->pd_scale = 1.0; e->touch_scale = 1.0; e->touch_noise = 0.0;
  if (P[P_dr_mass] > 0 || (e->dr_dirty & 1)) {
    mju_copy(m->body_mass, b->m->body_mass, m->nbody);
    mju_copy(m->body_inertia, b->m->body_inertia, 3 * m->nbody);
    if (P[P_dr_mass] > 0) {
      double ms = rr(e, 1.0 - P[P_dr_mass], 1.0 + P[P_dr_mass]);
      for (int bi = 0; bi < m->nbody; bi++) if (m->body_rootid[bi] == b->pelvis) {
        m->body_mass[bi] = b->m->body_mass[bi] * ms;
        for (int k = 0; k < 3; k++) m->body_inertia[3 * bi + k] = b->m->body_inertia[3 * bi + k] * ms;
      }
      e->dr_dirty |= 1;
    } else e->dr_dirty &= ~1;
    mj_setConst(m, d);
  }
  mj_resetData(m, d);
  double zx = rr(e, -5, 5), zy = rr(e, -5, 5), yaw = rr(e, -M_PI, M_PI), u = ru(e);
  int fallen = u < P[P_p_fallen], crouch = !fallen && u < P[P_p_fallen] + P[P_p_crouch] && b->nleg == 2;
  int bear = !fallen && !crouch && u < P[P_p_fallen] + P[P_p_crouch] + P[P_p_bear] && b->nleg == 2 && b->narm;
  // body constants, traits, style, friction
  e->ctx[8] = b->pel_rest; e->ctx[9] = b->head_rest; e->ctx[10] = log(b->mass / 70.0);
  sample_traits(e, P);
  sample_style(e, P);
  // Part of the time it is exactly the character it will be in play, slightly varied: slow and weak-legged together is rare by chance.
  e->is_chr = b->has_chr && ru(e) < P[P_chr_p];
  if (e->is_chr) {
    for (int k = 0; k < 4; k++) if (b->has_limb[k]) e->ctx[k] = clampd(b->chr[k] + rr(e, -0.05, 0.05), 0, 1);
    e->ctx[4] = clampd(b->chr[4] + rr(e, -0.06, 0.06), 0, 1); e->ctx[5] = b->chr[5] + rr(e, -0.03, 0.03);
    e->ctx[6] = clampd(b->chr[6] + rr(e, -0.1, 0.1), 0, 1); e->ctx[7] = clampd(b->chr[7] + rr(e, -0.08, 0.08), 0, 1);
    if (P[P_tone] > 0) { e->spine = clampd(b->chr[9] * rr(e, 0.8, 1.2), 0.1, 1); e->slack = b->chr[10]; e->stoop = P[P_stoop] * b->chr[5]; }
    e->arm0[0] = e->ctx[0]; e->arm0[1] = e->ctx[1]; e->side_t = b->chr[11];
  }
  double fr = rr(e, P[P_fric_lo], P[P_fric_hi]);
  // MuJoCo takes the larger friction of two touching surfaces, so the floor alone cannot be made slippery: scale both
  for (int g = 0; g < m->ngeom; g++)
    if (is_ground(b, g) || m->body_rootid[m->geom_bodyid[g]] == b->pelvis) m->geom_friction[3 * g] = b->m->geom_friction[3 * g] * fr;
  mju_copy(m->actuator_gainprm, b->m->actuator_gainprm, mjNGAIN * m->nu); mju_copy(m->actuator_biasprm, b->m->actuator_biasprm, mjNBIAS * m->nu);  // tone may have loosened them
  if (P[P_dr_damp] > 0 || (e->dr_dirty & 2)) {
    mju_copy(m->dof_damping, b->m->dof_damping, m->nv);
    if (P[P_dr_damp] > 0) {
      double ds = rr(e, 1.0 - P[P_dr_damp], 1.0 + P[P_dr_damp]);
      for (int i = 0; i < b->nact; i++) m->dof_damping[b->jv[i]] = b->m->dof_damping[b->jv[i]] * ds;
      e->dr_dirty |= 2;
    } else e->dr_dirty &= ~2;
  }
  if (P[P_dr_sol] > 0 || (e->dr_dirty & 4)) {
    mju_copy(m->geom_solref, b->m->geom_solref, 2 * m->ngeom);
    if (P[P_dr_sol] > 0) {
      double ss = rr(e, 1.0 - P[P_dr_sol], 1.0 + P[P_dr_sol]);
      for (int g = 0; g < m->ngeom; g++)
        if ((is_ground(b, g) || m->body_rootid[m->geom_bodyid[g]] == b->pelvis) && b->m->geom_solref[2 * g] > 0)
          m->geom_solref[2 * g] = fmax(0.004, b->m->geom_solref[2 * g] * ss);
      e->dr_dirty |= 4;
    } else e->dr_dirty &= ~4;
  }
  if (P[P_dr_pd] > 0) {
    e->pd_scale = rr(e, 1.0 - P[P_dr_pd], 1.0 + P[P_dr_pd]);
    for (int i = 0; i < b->nact; i++) {
      m->actuator_gainprm[mjNGAIN * i] = b->m->actuator_gainprm[mjNGAIN * i] * e->pd_scale;
      for (int j = 1; j < 3; j++) m->actuator_biasprm[mjNBIAS * i + j] = b->m->actuator_biasprm[mjNBIAS * i + j] * e->pd_scale;
    }
  }
  if (P[P_dr_touch] > 0) { e->touch_scale = rr(e, 1.0 - P[P_dr_touch], 1.0 + P[P_dr_touch]); e->touch_noise = 0.02 * P[P_dr_touch]; }
  mjtNum* q = d->qpos;
  q[b->rq] = zx; q[b->rq + 1] = zy;
  double ang = rr(e, 0, 2 * M_PI), dist = rr(e, 2, 8);
  q[b->pxq] = clampd(zx + dist * cos(ang), -9, 9); q[b->pyq] = clampd(zy + dist * sin(ang), -9, 9);
  e->gz = e->gp = 0; for (int k = 0; k < 2; k++) e->gh[k] = e->gf[k] = e->gl[k] = 0; e->rough = e->wall = 0; memset(e->scan, 0, sizeof e->scan); memset(e->sole, 0, sizeof e->sole); if (b->nt) m->body_pos[3 * b->player + 2] = b->m->body_pos[3 * b->player + 2];
  if (hypot(q[b->pxq] - zx, q[b->pyq] - zy) < 1.5) { q[b->pxq] = zx > 0 ? zx - 3 : zx + 3; }
  memset(e->prev, 0, sizeof e->prev); memset(e->raw, 0, sizeof e->raw);
  if (fallen) {
    double qt[4]; for (int k = 0; k < 4; k++) qt[k] = rn(e);
    mju_normalize4(qt); mju_copy4(q + b->rq + 3, qt);
    for (int i = 0; i < b->nact; i++) q[b->jq[i]] = b->lo[i] + (b->hi[i] - b->lo[i]) * rr(e, 0.1, 0.75);
    q[b->rq + 2] = 1.0;
    mj_kinematics(m, d);
    q[b->rq + 2] += rr(e, 0.02, 0.35) - lowest_geom(e);
    for (int k = 0; k < 6; k++) d->qvel[b->rv + k] = rn(e);
  } else if (crouch) {  // upright on its feet with bent knees: a waypoint every rise has to pass through
    double kn = rr(e, 0.4, 2.0), lean = rr(e, 0.0, P[P_crouch_lean]), hip = clampd(kn * rr(e, 0.45, 0.75) + lean, 0, 1.9);
    double yq[4] = {cos(yaw / 2), 0, 0, sin(yaw / 2)}, lq[4] = {cos(lean / 2), 0, sin(lean / 2), 0};
    mju_mulQuat(q + b->rq + 3, yq, lq);
    for (int i = 0; i < b->nact; i++) q[b->jq[i]] = clampd(rn(e) * 0.08, b->lo[i], b->hi[i]);
    for (int k = 0; k < b->nleg; k++) {
      Leg* g = &b->leg[k];
      double h = clampd(hip + rn(e) * 0.1, b->lo[g->hipy], b->hi[g->hipy]), kk = clampd(kn + rn(e) * 0.1, 0.05, 2.3);
      q[b->jq[g->hipy]] = h; q[b->jq[g->knee]] = kk;
      q[b->jq[g->anky]] = clampd(lean + kk - h, b->lo[g->anky], b->hi[g->anky]);
    }
    q[b->rq + 2] = 1.0;
    mj_kinematics(m, d);
    q[b->rq + 2] += 0.003 - lowest_geom(e);
    for (int k = 0; k < 3; k++) d->qvel[b->rv + k] = rn(e) * 0.2;
    for (int i = 0; i < b->nact; i++) e->prev[i] = e->raw[i] = clampd(q[b->jq[i]] / b->scale[i], -1, 1);
  } else if (bear) {  // on hands and feet, hips up: pitch the whole body until both stand on the same floor
    double pit = rr(e, 1.0, 1.4), kn = rr(e, 0.5, 2.0), hip = clampd(pit + kn * rr(e, 0.4, 0.6), 0, 1.95), lo_ = 0.4, hi_ = 2.3;
    double yq[4] = {cos(yaw / 2), 0, 0, sin(yaw / 2)};
    for (int i = 0; i < b->nact; i++) {
      const char* n = mj_id2name(m, mjOBJ_ACTUATOR, i);
      double c = strstr(n, "shoulder_y") ? pit + rr(e, -0.15, 0.3) : strstr(n, "elbow") ? rr(e, 0.05, 0.4) : strstr(n, "neck_y") ? -0.2 : rn(e) * 0.05;
      q[b->jq[i]] = clampd(c, b->lo[i], b->hi[i]);
    }
    for (int k = 0; k < b->nleg; k++) {
      Leg* g = &b->leg[k];
      double h = clampd(hip + rn(e) * 0.07, b->lo[g->hipy], b->hi[g->hipy]), kk = clampd(kn + rn(e) * 0.07, 0.05, 2.3);
      q[b->jq[g->hipy]] = h; q[b->jq[g->knee]] = kk; q[b->jq[g->anky]] = clampd(pit + kk - h, b->lo[g->anky], b->hi[g->anky]);
    }
    q[b->rq + 2] = 1.0;
    int h1 = m->site_bodyid[b->arm[0].hand_site], h2 = b->narm > 1 ? m->site_bodyid[b->arm[1].hand_site] : h1;
    for (int it = 0; it < 14; it++) {
      double th = 0.5 * (lo_ + hi_), lq[4] = {cos(th / 2), 0, sin(th / 2), 0};
      mju_mulQuat(q + b->rq + 3, yq, lq);
      mj_kinematics(m, d);
      if (lowest_of(e, h1, h2) > lowest_of(e, b->leg[0].foot, b->leg[1].foot)) lo_ = th; else hi_ = th;
    }
    q[b->rq + 2] += 0.004 - lowest_geom(e);
    for (int k = 0; k < 3; k++) d->qvel[b->rv + k] = rn(e) * 0.1;
    for (int i = 0; i < b->nact; i++) e->prev[i] = e->raw[i] = clampd(q[b->jq[i]] / b->scale[i], -1, 1);
  } else if (b->crawler && ru(e) < 0.65) {  // on its belly, arms out ahead or underneath
    double pit = rr(e, 1.15, 1.6), yq[4] = {cos(yaw / 2), 0, 0, sin(yaw / 2)}, lq[4] = {cos(pit / 2), 0, sin(pit / 2), 0};
    mju_mulQuat(q + b->rq + 3, yq, lq);
    for (int i = 0; i < b->nact; i++) {
      const char* n = mj_id2name(m, mjOBJ_ACTUATOR, i);
      double c = strstr(n, "shoulder_y") ? rr(e, 0.8, 2.7) : strstr(n, "elbow") ? rr(e, 0.1, 1.6) : strstr(n, "neck_y") ? -0.3 : rn(e) * 0.15;
      q[b->jq[i]] = clampd(c, b->lo[i], b->hi[i]);
    }
    q[b->rq + 2] = 1.0;
    mj_kinematics(m, d);
    q[b->rq + 2] += 0.01 - lowest_geom(e);
    for (int i = 0; i < b->nact; i++) e->prev[i] = e->raw[i] = clampd(q[b->jq[i]] / b->scale[i], -1, 1);
  } else {
    q[b->rq + 3] = cos(yaw / 2); q[b->rq + 6] = sin(yaw / 2);
    for (int i = 0; i < b->nact; i++) q[b->jq[i]] = clampd(rn(e) * 0.08, b->lo[i], b->hi[i]);
    q[b->rq + 2] = b->pel_rest;
    d->qvel[b->rv] = rn(e) * 0.3; d->qvel[b->rv + 1] = rn(e) * 0.3;
  }
  memset(d->xfrc_applied, 0, sizeof(mjtNum) * 6 * m->nbody);
  if (b->nt) {  // lay the ground, then lift the body clear of it
    t_reset(e, P); t_near(e); mj_kinematics(m, d);
    double up_ = 0;
    for (int g = 0; g < m->ngeom; g++) if (m->body_rootid[m->geom_bodyid[g]] == b->pelvis) {
      const mjtNum *x = d->geom_xpos + 3 * g, *R_ = d->geom_xmat + 9 * g, *s_ = m->geom_size + 3 * g; double hl = m->geom_type[g] == mjGEOM_CAPSULE ? s_[1] : 0;
      for (int k = -1; k <= 1; k++) { double X = x[0] + k * hl * R_[2], Y = x[1] + k * hl * R_[5], Z = x[2] + k * hl * R_[8] - s_[0]; up_ = fmax(up_, fmax(fmax(ground(e, X, Y), ground(e, X + s_[0], Y)), fmax(ground(e, X - s_[0], Y), fmax(ground(e, X, Y + s_[0]), ground(e, X, Y - s_[0])))) - Z); }
    }
    if (up_ > 0) q[b->rq + 2] += up_ + 0.005;
    mj_kinematics(m, d); t_sense(e, P, 1);
  }
  e->wscale = 1 - P[P_vig_muscle] * (1 - e->ctx[7]); e->limp_flex = P[P_limp_flex];
  mj_forward(m, d);
  e->strength_ep = P[P_strength] * rr(e, 0.95, 1.05);
  if (fallen) {  // land limp, so the start is a messy heap rather than a pose
    apply_strength(e, 0.12);
    for (int i = 0; i < b->nact; i++) e->prev[i] = rr(e, -0.3, 0.3);
    set_ctrl(e);
    phys(e, SUB * (int)rr(e, 15, 60), 0, 0, 0);
    for (int i = 0; i < b->nact; i++) e->prev[i] = e->raw[i] = clampd(d->qpos[b->jq[i]] / b->scale[i], -1, 1);
  }
  apply_strength(e, e->strength_ep);
  e->walkin = P[P_p_walkin];
  bot_reset(e, P[P_charge] > 0 && (P[P_charge] >= 1 || ru(e) < P[P_charge]));
  e->crowd = P[P_p_crowd]; e->t_td = -1000; e->tall = 0; e->stun = 0; e->strong = 1; e->bent = P[P_stoop] > 0; e->hpush = 0; e->hmove[0] = e->hmove[1] = 0.1; memset(e->hlast, 0, sizeof e->hlast); e->lean_m = e->ctx[5]; e->side_m = e->side_t; e->held = 0; e->pk[0] = e->pk[1] = -9; e->pk_t[0] = e->pk_t[1] = 9;
  if (fallen && P[P_p_crowd] > 0 && ru(e) < P[P_p_crowd]) { crowd_in(e, rr(e, 0, 2 * M_PI)); e->mode = M_CROWD; mj_forward(m, d); }
  if (P[P_bot_still] > 0) e->mode = M_STILL;
  double sc = sqrt(b->crawler ? 0.35 : b->pel_rest / 1.0);
  e->base_speed = e->speed_cmd = rr(e, P[P_speed_lo], P[P_speed_hi]) * sc;
  e->lurch = ru(e) < P[P_lurch] ? rr(e, 0.2, 1) : 0; e->going = 1; e->lurch_t = rr(e, 1.0, 4.0);
  // assist level for this episode
  e->test_ep = ru(e) < P[P_assist_test];
  double lev = e->is_chr ? e->level_chr : e->level;
  e->level_ep = P[P_assist] <= 0 || e->test_ep ? 0 : ru(e) < 0.3 ? lev * ru(e) : lev;
  // Optional pursuit curriculum. Keep the character's limbs and posture,
  // but teach it the full sampled speed range. Preserve the usual RNG draw.
  if (e->is_chr) {
    double usual = b->chr[8] * rr(e, 0.9, 1.1);
    if (P[P_chr_cmd] <= 0) e->base_speed = e->speed_cmd = usual;
  }
  if (P[P_assist] <= 0) e->test_ep = 1;
  e->t = 0; e->max_t = (int)(P[P_episode_s] / DT_CTRL);
  e->start_fallen = fallen; e->was_up = !fallen; e->falls = 0; e->last_td = -1;
  e->vbar = 0; e->up_tail = 0; e->down_since = fallen ? 0 : -1; e->bad = 0;
  for (int k = 0; k < 2; k++) { e->air[k] = e->kpk[k] = e->contact_t[k] = 0; e->kema[k] = 0.4; e->hair[k] = 0; e->hema[k] = 0.3; e->hland[k] = e->hlift[k] = e->hplant[k] = e->hheld[k] = e->hup[k] = e->hadv[k] = 0; e->hdist[k] = 1e3; e->ptop[k] = -10; e->padv[k] = e->travel[k] = 0; }
  e->last_hand = -1; e->hold = e->prog = e->asked = 0; e->press = 1; e->hprev[0] = e->hprev[1] = 0;
  e->push_left = 0; e->next_push = (int)(rr(e, 2, 6) / DT_CTRL);
  mj_kinematics(m, d); mj_comPos(m, d); t_sense(e, P, 1); e->tprog = e->task = 0;
  e->hcred = (d->site_xpos[3 * b->head_site + 2] - e->gz) / b->head_rest; e->pcred = (d->qpos[b->rq + 2] - e->gz) / b->pel_rest;
  e->pwr = 0; e->comv = 0; e->over[0] = e->over[1] = P[P_ds_target];
  e->comz = d->subtree_com[3 * b->pelvis + 2]; e->tpk[0] = e->tpk[1] = -1; e->tuck = tucked(b, d);
  tone(e);
}

// ---------------------------------------------------------------- step
static void privileged(const Env* e, float* o, double hn, double upc) {
  const Body* b = e->b;
  const mjData* d = e->d;
  double v[NPRIV] = {0};
  const mjtNum* cz = d->xmat + 9 * b->chest;
  v[0] = hn; v[1] = upc; v[2] = e->level_ep;
  v[3] = d->xfrc_applied[6 * b->chest] / b->weight * 2; v[4] = d->xfrc_applied[6 * b->chest + 1] / b->weight * 2;
  v[5] = e->m->geom_friction[3 * b->floor]; v[6] = e->vbar;
  v[7] = e->air[0] * 2; v[8] = e->air[1] * 2; v[9] = e->kpk[0]; v[10] = e->kpk[1]; v[11] = e->last_td;
  v[12] = e->mode == M_CHARGE; v[13] = e->phase * 0.25; v[14] = e->vx * 0.3; v[15] = e->vy * 0.3;
  v[16] = cz[2]; v[17] = cz[5]; v[18] = (d->subtree_com[3 * b->pelvis + 2] - e->gz) / b->head_rest; v[30] = e->D; v[31] = e->rough; v[19] = e->strength_ep * e->strong; v[20] = e->kema[0]; v[21] = e->kema[1];
  if (b->crawler) { v[7] = e->hair[0] * 2; v[8] = e->hair[1] * 2; v[11] = e->last_hand; v[20] = e->hema[0]; v[21] = e->hema[1]; }
  { const mjtNum* hR = d->xmat + 9 * b->head; v[26] = hR[8]; v[27] = d->cvel[6 * b->head] * 0.2; v[28] = d->cvel[6 * b->head + 1] * 0.2; v[29] = e->pwr * 0.1; }
  v[22] = e->hcred; v[23] = e->pcred; v[24] = e->lurch ? e->lurch_t : 0; v[25] = e->base_speed;
  for (int i = 0; i < NPRIV; i++) o[i] = (float)clampd(v[i], -10, 10);
}

// Floor load on one body part, in body weights, from the floor contacts themselves. Touch sensors feel every contact, the zombie's own
// body included: the crawler learned to press its hands on its own chest and head to look planted, and to hug its chest to look belly-down.
static double floor_on(const Env* e, int body) {
  const Body* b = e->b;
  const mjData* d = e->d;
  double sum = 0, f[6];
  for (int c = 0; c < d->ncon; c++) {
    int g1 = d->contact[c].geom1, g2 = d->contact[c].geom2;
    int f1 = is_ground(b, g1); if (!f1 && !is_ground(b, g2)) continue;
    if (e->m->geom_bodyid[f1 ? g2 : g1] != body) continue;
    mj_contactForce(e->m, d, c, f);
    sum += f[0];
  }
  return sum / b->weight;
}
// Load on an arm that crawls: hand or forearm. People crawl on a planted forearm.
static double arm_load(const Env* e, int k) {
  const Arm* a = &e->b->arm[k];
  return floor_on(e, e->m->site_bodyid[a->hand_site]) + floor_on(e, a->fore);
}

static void env_step(Pool* p, int idx) {
  const double* P = p->P;
  Env* e = &p->env[idx];
  Body* b = e->b;
  mjModel* m = e->m;
  mjData* d = e->d;
  const int na = b->nact;
  const float* act = p->act + (size_t)idx * na;
  double beta = P[P_act_filter], rate = 0;
  int hold = P[P_dr_delay] > 0 && ru(e) < P[P_dr_delay];
  for (int i = 0; i < na; i++) {
    double a = hold ? e->raw[i] : clampd(act[i], -1, 1);
    rate += sq(a - e->raw[i]);
    e->raw[i] = a;
    e->prev[i] = beta * e->prev[i] + (1 - beta) * a;
  }
  rate /= na;
  set_ctrl(e);

  speed_request(e);
  // traits may change in play (a limb is damaged): same during training
  if (P[P_trait_p] > 0 && !e->is_chr && ru(e) < DT_CTRL / P[P_trait_switch_s]) { sample_traits(e, P); apply_strength(e, e->strength_ep); }

  // ---- training-only forces on the chest
  mjtNum* xf = d->xfrc_applied + 6 * b->chest;
  mju_zero(xf, 6);
  double head_z = d->site_xpos[3 * b->head_site + 2] - e->gz, hn = head_z / b->head_rest, gz0 = e->gz;
  const mjtNum* cR = d->xmat + 9 * b->chest;
  if (b->crawler && e->level_ep > 0) {
    // Training only: while a planted hand is being drawn back toward the body, the body gets some extra forward pull. Fades to none.
    double px = d->qpos[b->pxq] - d->qpos[b->rq], py = d->qpos[b->pyq] - d->qpos[b->rq + 1], pn_ = fmax(hypot(px, py), 1e-6), help = 0;
    for (int k = 0; k < b->narm; k++) {
      const mjtNum *h = d->site_xpos + 3 * b->arm[k].hand_site, *u = d->xpos + 3 * b->arm[k].upper;
      double ahead = ((h[0] - u[0]) * px + (h[1] - u[1]) * py) / pn_ / b->arm[k].len, back = (e->hprev[k] - ahead) / DT_CTRL;
      e->hprev[k] = ahead;
      help += clampd(arm_load(e, k) / 0.1, 0, 1) * clampd(back / 1.0, 0, 1) * clampd((ahead + 0.3) / 0.3, 0, 1);
    }
    double F = e->level_ep * 0.45 * b->weight * fmin(help, 1.0);
    xf[0] += F * px / pn_; xf[1] += F * py / pn_;
  } else if (e->level_ep > 0) {
    double L = e->level_ep, need = clampd((P[P_assist_top] - hn) / 0.3, P[P_assist_floor], 1.0);  // nothing once it is on its feet
    xf[2] += L * P[P_assist_force] * b->weight * need;
    double K = L * P[P_assist_right] * b->weight * b->pel_rest * need;
    xf[3] += K * cR[5]; xf[4] += -K * cR[2];  // cross(chest_up, world_up)
  }
  if (P[P_push] > 0) {
    if (e->push_left > 0) { e->push_left--; for (int k = 0; k < 3; k++) xf[k] += e->push[k]; }
    else if (--e->next_push <= 0) {
      double a = rr(e, 0, 2 * M_PI), mag = rr(e, 80, 450) * P[P_push_scale] * b->mass / 70.0;
      e->push[0] = mag * cos(a); e->push[1] = mag * sin(a); e->push[2] = rr(e, -60, 60) * b->mass / 70.0;
      e->push_left = (int)(rr(e, 0.06, 0.3) / DT_CTRL); e->next_push = (int)(rr(e, 3, 9) / DT_CTRL);
    }
  }

  double pd0 = hypot(d->qpos[b->pxq] - d->qpos[b->rq], d->qpos[b->pyq] - d->qpos[b->rq + 1]);
  bot_update(e, d->qpos[b->rq], d->qpos[b->rq + 1], pd0 < b->touch_r);
  e->wpos = 0;
  t_step(e, P);
  phys(e, SUB, e->vx, e->vy, e->cap);
  t_sense(e, P, 0);

  int bad = 0;
  if (d->warning[mjWARN_BADQACC].number || d->warning[mjWARN_BADQPOS].number || d->warning[mjWARN_BADQVEL].number) bad = 1;
  for (int k = 0; k < 3 && !bad; k++) if (!isfinite(d->qpos[b->rq + k]) || fabs(d->qpos[b->rq + k]) > 14) bad = 1;

  // ---------------------------------------------------------------- reward
  double R[9];
  pelvis_R(e, R);
  const mjtNum *q = d->qpos, *v = d->qvel;
  double tx = q[b->pxq] - q[b->rq], ty = q[b->pyq] - q[b->rq + 1], dist = hypot(tx, ty), dx = tx / fmax(dist, 1e-6), dy = ty / fmax(dist, 1e-6);
  double vto = v[b->rv] * dx + v[b->rv + 1] * dy, vlat = -v[b->rv] * dy + v[b->rv + 1] * dx;
  e->vbar += (vto - e->vbar) * (DT_CTRL / 0.3);
  double hz_prev = head_z;
  head_z = d->site_xpos[3 * b->head_site + 2] - e->gz; hn = head_z / b->head_rest;
  double head_vz = (head_z + e->gz - hz_prev - gz0) / DT_CTRL;
  double pz_ = q[b->rq + 2] - e->gz, pn = pz_ / b->pel_rest, upp = clampd(R[8], 0, 1), upc = cR[8];
  // Height is credited no faster than the zombie's own vigour allows: leaping up earns nothing extra, falling costs at once.
  double vig = e->ctx[7], rate_up = P[P_rise_slow] + (P[P_rise_fast] - P[P_rise_slow]) * vig;
  e->hcred = fmin(hn, e->hcred + rate_up * DT_CTRL / b->head_rest);
  e->pcred = fmin(pn, e->pcred + 0.62 * rate_up * DT_CTRL / b->pel_rest);
  double hr = e->hcred, pr = fmin(e->pcred, e->hcred + 0.35);  // hips up with the head on the floor is a dead end: the head has to follow
  if (P[P_kneel_cap] < 1 && b->nleg) {
    double planted = 0;  // a loaded foot with its knee up off the floor
    for (int k = 0; k < b->nleg; k++) {
      Leg* g = &b->leg[k]; const mjtNum* o = m->body_pos + 3 * g->foot;
      double kz = (d->xpos[3 * m->body_parentid[g->foot] + 2] - e->gf[k]) / fmax(sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]), 1e-3);
      planted = fmax(planted, clampd((kz - 0.45) / 0.3, 0, 1) * clampd((d->sensordata[g->heel] + d->sensordata[g->toe]) / (0.06 * b->weight), 0, 1));
    }
    if (P[P_kneel_hand] > 0 && b->narm) {
      double hl_ = 0;
      for (int k = 0; k < b->narm; k++) hl_ += d->site_xpos[3 * b->arm[k].hand_site + 2] - e->gh[k] < 0.2 ? floor_on(e, m->site_bodyid[b->arm[k].hand_site]) : 0;
      e->hpush = fmax(hl_, e->hpush - DT_CTRL * 0.24);
      planted *= 1 - 0.6 * P[P_kneel_hand] * (1 - clampd(e->hpush / (b->narm > 1 ? 0.12 : 0.08), 0, 1));
    }
    hr = fmin(hr, P[P_kneel_cap] + (1 - P[P_kneel_cap]) * planted);
    pr = fmin(pr, hr + 0.35);
  }
  double comz = d->subtree_com[3 * b->pelvis + 2], comv = (comz - e->comz) / DT_CTRL;
  e->comz = comz;
  double gate = b->crawler ? 1.0 : clampd((hr * upp - 0.55) / 0.22, 0, 1), down = 1 - gate;
  double gap = dist - b->body_r;                                     // trunk to trunk
  double veff = e->speed_cmd * clampd((gap - 0.08) / 0.3, 0, 1);     // no polite braking: full speed until the arms meet the player
  double fn = fmax(hypot(R[0], R[3]), 1e-6), face = (R[0] * dx + R[3] * dy) / fn;
  double cn = fmax(hypot(cR[0], cR[3]), 1e-6), chx = cR[0] / cn, chy = cR[3] / cn, facec = chx * dx + chy * dy;
  if (P[P_turn_free] > 0 && !b->crawler) {  // the head finds him first; the body comes round after it
    double fr = P[P_turn_free] * (1.2 - 0.5 * vig);
    face = cos(fmax(acos(clampd(face, -1, 1)) - fr, 0)); facec = cos(fmax(acos(clampd(facec, -1, 1)) - 0.5 * fr, 0));
  }
  double fg = clampd(fmin(face, facec), 0, 1);                       // progress counts as far as hips and chest point at the player
  double belly = 0;
  if (b->crawler) {
    // A torso with no legs belongs on its belly: chest to the floor, spine along the ground, head end toward the player.
    // Nothing it does upright on the stump earns progress, so hopping is worthless.
    double hz = fmax(hypot(cR[2], cR[5]), 1e-6);
    // Flat (people crawl within about 10 degrees of it) and with belly or chest really pressing on the floor: it learned to prop
    // itself on forearms and hips with an arched back, which reads as a press-up.
    double press = clampd(floor_on(e, b->chest) / 0.1, 0, 1);  // the belly is part of the chest body
    e->press += (press - e->press) * (DT_CTRL / 0.4);
    double pz = R[8];
    belly = clampd((-cR[6] - 0.2) / 0.5, 0, 1) * clampd((P[P_cr_flat] + 0.35 - cR[8]) / 0.35, 0, 1) * clampd((P[P_cr_flat] + 0.45 - pz) / 0.4, 0, 1);
    gate = belly; down = 0;
    face = facec = (cR[2] * dx + cR[5] * dy) / hz;
    fg = clampd((face - 0.5) / 0.4, 0, 1);  // head first: no sidling
    // Progress is only worth something while a hand is planted ahead and carrying weight. Without this it learned to throw
    // its arms about and jerk along on the swing.
    double h_ = 0;
    for (int k = 0; k < b->narm; k++) {
      const mjtNum *h = d->site_xpos + 3 * b->arm[k].hand_site, *u = d->xpos + 3 * b->arm[k].upper;
      double ahead = ((h[0] - u[0]) * dx + (h[1] - u[1]) * dy) / b->arm[k].len;
      double v6[6], ld = arm_load(e, k), settled = 1;
      // The pull so far: how far the body has come past a hand that stayed put. A new pull starts only after a real reach (0.1 s in the air),
      // and ground the hand itself creeps forward is taken off, so trembling along never adds up. Short losses of contact do no harm.
      if (e->ptop[k] < -5 || (ld > 0.02 && e->hair[k] > 0.1)) { e->ptop[k] = ahead; e->padv[k] = 0; e->hpos[k][0] = h[0]; e->hpos[k][1] = h[1]; }
      e->padv[k] += vto * DT_CTRL / b->arm[k].len;
      if (ld > 0.02) e->travel[k] = clampd(fmin(e->ptop[k] - ahead, e->padv[k]) - fmax((h[0] - e->hpos[k][0]) * dx + (h[1] - e->hpos[k][1]) * dy, 0) / b->arm[k].len, 0, 1);
      else if (e->hair[k] > 0.1) e->travel[k] = 0;
      if (P[P_cr_plant] > 0) {  // a pat is not a pull: the hold counts in proportion to how long the hand has stayed planted, and skating winds that back
        mj_objectVelocity(m, d, mjOBJ_SITE, b->arm[k].hand_site, v6, 0);
        if (ld > 0.02 && hypot(v6[3], v6[4]) > P[P_cr_skate]) e->hplant[k] = fmax(e->hplant[k] - 3 * DT_CTRL, 0);
        settled = clampd(e->hplant[k] / P[P_cr_plant], 0.05, 1);
      }
      if (P[P_cr_travel] > 0) settled = clampd((e->travel[k] - 0.03) / P[P_cr_travel], 0.05, 1);
      h_ = fmax(h_, clampd(ld / 0.12, 0, 1) * clampd((ahead + 0.15) / 0.3, 0, 1) * settled);
    }
    e->hold += (h_ - e->hold) * (DT_CTRL / 0.25);
    e->prog += fmin(fmax(e->vbar, 0), veff * 1.2) * fg * belly * clampd(e->hold * 1.5, 0, 1); e->asked += veff;
  }

  double r_height, r_track, r_face, r_look, r_lean = 0, r_reach = 0, r_hands = 0, r_gait = 0, cost = 0;
  if (b->crawler) {
    double idle = clampd(e->speed_cmd / 0.07, 0, 1) * clampd((gap - 0.05) / 0.3, 0, 1) * (1 - clampd(e->vbar / 0.06, 0, 1));  // asked to come and lying there
    r_height = (1 - P[P_cr_idle] * idle) * P[P_cr_belly] * (0.3 * 0.5 * (1 - cR[6]) + 0.7 * belly * (1 - P[P_cr_press] + P[P_cr_press] * e->press)) + P[P_cr_head] * belly * clampd((head_z - 0.09) / 0.07, 0, 1);  // head just off the floor, looking
  } else {
    // Height only, with no reward for an upright pelvis until it is well off the floor: all-fours and kneeling must
    // be worth more than sitting, or the only route it finds is a sit-up with the arms trailing behind.
    r_height = P[P_w_head] * clampd(hr / 0.88, 0, 1) + P[P_w_pelvis] * clampd(pr / 0.88, 0, 1)
             + P[P_w_up] * upp * clampd((pr - 0.45) / 0.35, 0, 1);
    double tk = tucked(b, d);  // paid once for each bit the feet come in under the weight, and taken back when they leave: standing about earns nothing
    r_height += P[P_w_tuck] * (tk - e->tuck); e->tuck = tk;
  }
  double sig = P[P_track_sigma] * (1 - P[P_slow_track] * (1 - clampd(veff / 0.8, 0, 1))), vgo = clampd(e->vbar / (P[P_slow_track] > 0 ? fmin(0.3, fmax(0.8 * veff, 0.1)) : 0.3), 0, 1);
  // the bell curve alone is flat at a standstill when the request is brisk, so a heavy body never finds its first step: add a slope
  double prog_ = veff > 0.05 ? clampd(e->vbar / veff, -0.5, 1) - P[P_over_track] * clampd(e->vbar / veff - 1.2, 0, 1) : exp(-sq(e->vbar / 0.15));
  r_track = P[P_w_track] * gate * (0.6 * exp(-sq((e->vbar - veff) / sig)) + 0.4 * prog_) * (0.15 + 0.85 * fg);
  if (b->crawler) {  // crawling pace is slow, so lying still must earn nothing: paid in proportion to progress, up to the request
    double sp = e->vbar / fmax(veff, 0.05);
    r_track = veff < 0.04 ? P[P_w_track] * gate * exp(-sq(e->vbar / 0.1)) : 1.6 * P[P_w_track] * gate * fg * (P[P_cr_plant] > 0 ? 0.04 + 0.96 * clampd(1.6 * (e->hold - 0.12), 0, 1) : 0.12 + 0.88 * clampd(1.5 * e->hold, 0, 1)) * (clampd(sp, -0.5, 1) - clampd(sp - 1.2, 0, 1.5));
  }
  r_face = P[P_w_face] * gate * 0.25 * (2 + face + facec);
  double shot = 1;
  {  // eyes on the player, also while it is down
    const mjtNum *hR = d->xmat + 9 * b->head, *hp = d->geom_xpos + 3 * b->head_geom;
    double lx = q[b->pxq] - hp[0], ly = q[b->pyq] - hp[1], lz = P[P_eye_z] + e->gp - hp[2], n = fmax(sqrt(lx * lx + ly * ly + lz * lz), 1e-6);
    double close = clampd((dist - b->body_r < 0 ? 1 : (2.0 - (dist - b->body_r)) / 1.0), 0, 1);  // up close it lifts its face to you
    double cosf = (hR[0] * lx + hR[3] * ly + hR[6] * lz) / n, off = acos(clampd(cosf, -1, 1));
    if (P[P_in_shot] > 0 && close > 0 && !b->crawler) {
      double elev = fabs(atan2(-lz, fmax(hypot(lx, ly), 1e-3))), clear = 1;  // from his eyes to the face
      for (int k = 0; k < b->narm; k++) {
        int hb = m->site_bodyid[b->arm[k].hand_site], fb = m->body_parentid[hb];
        const mjtNum *A = d->xpos + 3 * b->arm[k].upper, *B = d->xpos + 3 * fb, *C = d->site_xpos + 3 * b->arm[k].hand_site;
        for (int i = 1; i <= 10; i++) {
          double t = i <= 4 ? i / 4.0 : (i - 4) / 6.0, x[3];
          for (int j = 0; j < 3; j++) x[j] = i <= 4 ? A[j] + t * (B[j] - A[j]) : B[j] + t * (C[j] - B[j]);
          double wx = x[0] - hp[0], wy = x[1] - hp[1], wz = x[2] - hp[2], u = clampd((wx * lx + wy * ly + wz * lz) / (n * n), 0.08, 0.95);
          double g_ = sqrt(sq(wx - u * lx) + sq(wy - u * ly) + sq(wz - u * lz));
          clear = fmin(clear, clampd((g_ - 0.09) / 0.06, 0, 1));
        }
      }
      shot = 1 - P[P_in_shot] * 0.8 * (1 - clear * clampd(1 - (elev - 0.35) / 0.17, 0, 1));
    }
    // The cosine is flat where it matters (a face 50 degrees off still got 82%), so up close the angle itself is paid: a slope all the way in and a peak on his eyes.
    if (b->crawler && P[P_cr_face] > 0) {  // chin forward and up 25 degrees toward the player, at any distance
      double hl = fmax(hypot(lx, ly), 1e-6), pt_ = 0.436 + 0.349 * P[P_cr_face_near] * clampd((1.6 - hypot(lx, ly)) / 0.5, 0, 1), c25 = cos(pt_), s25 = sin(pt_), o_ = acos(clampd((hR[0] * lx + hR[3] * ly) / hl * c25 + hR[6] * s25, -1, 1));
      cost += P[P_cr_roll] * clampd((fabs(asin(clampd(cR[7], -1, 1))) - 0.21) / 0.3, 0, 1);
      cost -= P[P_cr_face] * (0.5 * exp(-sq(o_ / 0.5)) + 0.5 * clampd(1 - o_ / 1.7, 0, 1));
    }
    r_look = P[P_w_look] * (0.3 + 0.7 * gate) * 0.5 * (1 + cosf)
           + P[P_w_near] * shot * close * gate * (0.4 + 0.6 * clampd((e->ctx[4] - 0.15) / 0.2, 0, 1)) * (0.5 * exp(-sq(off / P[P_near_sig])) + 0.5 * clampd(1 - off / 1.2, 0, 1));
  }
  if (!b->crawler) {
    double lean = atan2(cR[2] * chx + cR[5] * chy, fmax(cR[8], 1e-6)), side = atan2(-cR[2] * chy + cR[5] * chx, fmax(cR[8], 1e-6));
    if (P[P_lean_line] > 0) {  // lean of the line from the hips to the root of the neck, against the same line standing straight: tucking the hips under does not count as leaning
      const mjtNum *hp = d->xpos + 3 * b->head, *lt = d->xpos + 3 * b->leg[0].thigh, *rt = d->xpos + 3 * b->leg[1].thigh;
      double wx = hp[0] - 0.5 * (lt[0] + rt[0]), wy = hp[1] - 0.5 * (lt[1] + rt[1]), wz = hp[2] - 0.5 * (lt[2] + rt[2]);
      lean += P[P_lean_line] * (atan2(wx * chx + wy * chy, fmax(wz, 1e-6)) - b->line0 - lean);
    }
    if (P[P_lean_avg] > 0) {
      double a = P[P_lean_avg] * (1 - DT_CTRL / 1.0);
      e->lean_m = gate > 0 ? a * e->lean_m + (1 - a) * lean : lean; e->side_m = gate > 0 ? a * e->side_m + (1 - a) * side : side;
      lean = e->lean_m; side = e->side_m - e->side_t;
    }
    double nl = P[P_near_lean] > 0 ? clampd((1.2 - gap) / 0.5, 0, 1) : 0,  /* it straightens to look at him */ el = fabs(lean - (e->ctx[5] * (1 - nl) + P[P_near_lean] * nl));
    r_lean = P[P_w_lean] * gate * (0.6 * exp(-sq(el / 0.18)) + 0.4 * clampd(1 - el / 0.9, 0, 1));
    cost += P[P_c_side] * gate * fmin(sq(fmax(fabs(side) - (P[P_lean_avg] > 0 ? 0.04 : 0.12), 0) / 0.15), 4);  // free to rock about 7 degrees to each side
  }
  // arms: forward extension of each working arm toward the player; more when close
  {
    double near = clampd((1.55 - gap) / 0.6, 0, 1), wsum = 0, s = 0; int held = 0;  // arms come up at arm's length plus a stride, not before
    const mjtNum* cp = d->xpos + 3 * b->chest;
    for (int k = 0; k < b->narm; k++) {
      Arm* a = &b->arm[k];
      const mjtNum *h = d->site_xpos + 3 * a->hand_site, *u = d->xpos + 3 * a->upper;
      double w = clampd((e->ctx[a->side] - 0.25) / 0.5, 0, 1), room = (hypot(q[b->pxq] - u[0], q[b->pyq] - u[1]) - 0.2) / a->len;
      double want = e->ctx[6] * (0.28 + 0.67 * near);
      want = fmin(want, fmax(room, 0.3));
      double ext = ((h[0] - u[0]) * dx + (h[1] - u[1]) * dy) / a->len, er = fabs(ext - want);
      s += w * (0.5 * exp(-sq(er / 0.2)) + 0.5 * clampd(1 - er / 1.8, 0, 1)); wsum += w;  // never flat: an arm parked behind is drawn forward
      if (!b->crawler && P[P_w_raise] > 0) r_reach += P[P_w_raise] * shot * near * gate * e->ctx[6] * w * (1 - P[P_raise_ext] * (1 - clampd((ext - 0.15) / 0.35, 0, 1))) * clampd((h[2] - e->gz - 0.62 * b->head_rest) / (0.2 * b->head_rest), 0, 1) / b->narm;  // up to his chest and face, where he sees them
      if (!b->crawler) {
        double whip = 0;  // swing is judged by how far the hand strays from its own slow average, not by joint speed, which exploration noise swamps
        if (e->t == 0) e->extm[k] = ext;
        e->extm[k] += (ext - e->extm[k]) * (DT_CTRL / 1.0);
        for (int i = 0; i < na; i++) if (b->limb[i] == a->side && m->jnt_bodyid[m->actuator_trnid[2 * i]] == a->upper) whip += sq(fmax(fabs(v[b->jv[i]]) - 3.0, 0) / 4.0);
        cost += w * P[P_c_swing] * gate * (1 - near) * fmin(sq(fmax(fabs(ext - e->extm[k]) - P[P_swing_free], 0) / 0.15), 4) / b->narm;
        cost += w * P[P_c_fling] * down * (clampd((h[2] - u[2] - 0.05) / 0.25, 0, 1) + 0.25 * fmin(whip, 2));  // no throwing the arms up to be pulled off the floor by them
      }
      if (!b->crawler && a->hand_s >= 0) {
        // Down: weight on a hand in front of the chest is paid, a prop behind the back costs; and raising the body with loaded hands is paid.
        double xh = cR[0] * (h[0] - cp[0]) + cR[3] * (h[1] - cp[1]) + cR[6] * (h[2] - cp[2]), front = clampd(xh / 0.15, -1, 1);
        double fw = down > 0 && h[2] - e->gh[k] < 0.15 ? floor_on(e, m->site_bodyid[a->hand_site]) : 0;
        r_hands += P[P_w_hands] * down * fmin(fw / 0.15, 1) * front + P[P_w_handlift] * down * fmin(fw, 0.35) * fmax(front, 0) * clampd(comv, -0.6, 0.6);
      }
    }
    if (near > 0 && P[P_w_grab] > 0 && gap < 1.2) {  // hands on the player, from solver contacts
      int hit[2] = {0, 0};
      for (int c = 0; c < d->ncon; c++) {
        int g1 = d->contact[c].geom1, g2 = d->contact[c].geom2;
        int b1 = m->geom_bodyid[g1], b2 = m->geom_bodyid[g2], o = b1 == b->player ? b2 : b2 == b->player ? b1 : -1;
        for (int k = 0; k < b->narm && o >= 0; k++) if (o == m->site_bodyid[b->arm[k].hand_site]) hit[k] = 1;
      }
      for (int k = 0; k < b->narm; k++) r_reach += P[P_w_grab] * gate * e->ctx[6] * hit[k] / b->narm;
      held = hit[0] || hit[1];
      if (P[P_w_claw] > 0) for (int k = 0; k < b->narm; k++) {  // clawing: a hand that has him draws in 12 cm, then has to reach out again
        const mjtNum *h = d->site_xpos + 3 * b->arm[k].hand_site, *u = d->xpos + 3 * b->arm[k].upper;
        double x = (h[0] - u[0]) * dx + (h[1] - u[1]) * dy;
        e->pk[k] = fmax(e->pk[k], x); e->pk_t[k] += DT_CTRL;
        if (hit[k] && e->pk[k] - x > P[P_claw_m]) { r_reach += P[P_w_claw] * P[P_claw_m] / 0.12 * gate * clampd(1.5 * e->ctx[6], 0, 1) * clampd(e->pk_t[k] / (P[P_claw_m] / 0.12), 0, 1); e->pk[k] = x; e->pk_t[k] = 0; }
      }
      if (b->crawler) r_reach += P[P_cr_grab] * held;
      for (int k = 0; k < b->narm; k++) {  // how much a hand moves, seen from him
        const mjtNum* h = d->site_xpos + 3 * b->arm[k].hand_site; double x[3] = {h[0] - q[b->pxq], h[1] - q[b->pyq], h[2]}, mv = sqrt(sq(x[0] - e->hlast[k][0]) + sq(x[1] - e->hlast[k][1]) + sq(x[2] - e->hlast[k][2])) / DT_CTRL;
        e->hmove[k] += (fmin(mv, 1) - e->hmove[k]) * 0.03; for (int j = 0; j < 3; j++) e->hlast[k][j] = x[j];
      }
      for (int k = 0; k < b->narm; k++) r_reach += P[P_w_hold] * (1 - P[P_hold_move] * (1 - clampd(e->hmove[k] / 0.1, 0, 1))) * gate * clampd(1.5 * e->ctx[6], 0, 1) * hit[k] * (0.3 + 0.7 * clampd((d->site_xpos[3 * b->arm[k].hand_site + 2] - e->gp - 0.85) / 0.3, 0, 1)) / b->narm;
    }
    if (wsum > 0 && !b->crawler) r_reach += P[P_w_reach] * gate * s / wsum;
    e->held += (held - e->held) * 0.1;
  }
  if (b->crawler) {
    // The pull, with no clock: a hand earns credit when it lands well ahead of its shoulder after a real reach, more if the
    // other hand landed last; the worse of two working arms sets a steady term. The belly has to stay on the floor.
    double go = clampd(e->speed_cmd / 0.07, 0, 1) * clampd((gap - 0.05) / 0.3, 0, 1), moving = clampd(e->vbar / 0.06, 0, 1);
    int used = 0;
    double worst = 1;
    for (int k = 0; k < b->narm; k++) {
      Arm* a = &b->arm[k];
      double str = e->ctx[a->side];
      const mjtNum *h = d->site_xpos + 3 * a->hand_site, *u = d->xpos + 3 * a->upper;
      double ahead = ((h[0] - u[0]) * dx + (h[1] - u[1]) * dy) / a->len, load = arm_load(e, k);
      r_reach += P[P_cr_reach] * (0.3 + 0.7 * gate) * clampd(str, 0.2, 1) * clampd((ahead + 0.6) / 1.05, 0, 1) / b->narm;  // arms out in front, not trailing
      if (load > 0.05) r_reach += 0.3 * gate * clampd(q[b->jq[a->elbow]] / 1.8, 0, 1) / b->narm;  // on a bent, planted forearm
      if (load < 0.02) { if (e->hair[k] == 0) { e->hlift[k] = ahead; e->hheld[k] = e->hplant[k]; e->hplant[k] = 0; e->hup[k] = 0; e->hadv[k] = e->travel[k] * a->len; } e->hair[k] += DT_CTRL; e->hup[k] = fmax(e->hup[k], h[2] - e->gh[k]); }
      else {
        // every landing costs unless the pull before it was a long one and the other hand held the body meanwhile: no patting
        if (e->hair[k] > (P[P_cr_plant] > 0 ? 0.0 : 0.02)) {  // one-step flickers count too: it learned to buzz its hands on the floor to slip under this
          double got = clampd((e->hland[k] - e->hlift[k]) / P[P_cr_pull], 0, 1);
          cost += P[P_cr_tap] * gate * go * (1 - got * (b->narm < 2 || e->last_hand != k ? 1.0 : 0.4));
        }
        if (e->hair[k] > 0.1) {
          // the pull just finished ran from where the hand was planted to where it let go, in arm lengths. Squared: short, quick
          // flicks are worth next to nothing, one long haul with a straight arm is worth a lot.
          double pull = clampd((e->hland[k] - e->hlift[k]) / P[P_cr_pull], 0, 1), alt = b->narm < 2 || e->last_hand != k ? 1.0 : 0.3;
          pull *= sqrt(clampd(e->hheld[k] / P[P_cr_hold], 0, 1) * clampd(e->hair[k] / 0.35, 0, 1));  // a slow haul and a slow reach: people hold a plant for over a second
          pull *= 0.4 + 0.6 * clampd((e->hup[k] - 0.05) / 0.08, 0, 1);  // the hand comes up off the floor to reach
          double reach = pull * pull * (0.3 + 0.7 * clampd(ahead / 0.42, 0, 1));
          // The main wage: ground gained toward the player during that one planted pull. Vibrating along earns none of it.
          r_gait += P[P_cr_haul] * gate * fg * alt * pull * clampd(e->hadv[k] / (0.45 * a->len), 0, 1);
          r_gait += P[P_cr_stroke] * gate * go * (0.3 + 0.7 * moving) * fg * reach * alt;
          e->hema[k] += 0.4 * (reach * alt - e->hema[k]);
          e->hland[k] = ahead; e->hdist[k] = dist;
          e->last_hand = k;
          e->st[a->side == 0 ? S_steps_l : S_steps_r]++;
          e->st[a->side == 0 ? S_knee_l : S_knee_r] += ahead;
          e->st[a->side == 0 ? S_air_l : S_air_r] += e->hair[k];
        }
        if (e->hair[k] > 0 && e->hair[k] <= 0.06) e->hplant[k] = e->hheld[k];  // a flicker in the middle of a pull does not end it
        e->hair[k] = 0; e->hplant[k] += DT_CTRL;
        // a planted hand should hold its ground while the body slides past it
        double v6[6];
        mj_objectVelocity(m, d, mjOBJ_SITE, a->hand_site, v6, 0);
        double sv = hypot(v6[3], v6[4]);
        if (load > 0.1) cost += P[P_c_slip] * gate * fmin(sv * sv / (sv + 0.08), 1.0);
      }
      if (e->hair[k] > 1.5) e->hema[k] *= 0.97;
      cost += 0.8 * clampd((h[2] - fmax(e->gh[k], e->gz) - 0.28 - 0.2 * e->rough) / 0.25, 0, 1);  // arms belong near the floor, not waving
      if (str > 0.35) { used++; worst = fmin(worst, e->hema[k]); }
    }
    if (used) r_gait += P[P_cr_both] * gate * go * moving * worst;
    double trunk = (d->sensordata[b->s_pelvis] + d->sensordata[b->s_chest]) / b->weight, vz = v[b->rv + 2];
    if (trunk < 0.05) cost += P[P_cr_lift];                             // belly off the floor: a hop or a handstand
    cost += P[P_cr_bounce] * fmin(sq(fmax(fabs(vz) - 0.12, 0) / 0.3), 3);  // no bouncing
    cost += 0.6 * clampd((cR[8] - 0.5) / 0.4, 0, 1);                      // no sitting up on the stump
  }
  // legs, with no clock: credit is paid when a foot lands after a real swing, only if the other foot carried the body
  // meanwhile and landed last (so both legs must step), scaled by how much the knee bent and how long it was in the air.
  int airborne = 0, nfoot[2] = {0, 0};
  double slip = 0, stepping = clampd(veff / 0.25, 0, 1) * (1 - P[P_hold_stop] * e->held), calm = 1 - P[P_step_free] * clampd((hypot(v[b->rv], v[b->rv + 1]) - fmax(e->speed_cmd, 0.1) - 0.25) / 0.2, 0, 1), halt = b->crawler ? 0 : fmax(1 - clampd(e->speed_cmd / 0.05, 0, 1), P[P_hold_stop] * e->held) * (1 - P[P_step_free] * clampd((hypot(v[b->rv], v[b->rv + 1]) - 0.15) / 0.2, 0, 1));  // shoved: stepping is what saves it
  for (int k = 0; k < b->nleg; k++) {
    Leg* g = &b->leg[k];
    nfoot[k] = d->sensordata[g->heel] + d->sensordata[g->toe] > 0.02 * b->weight;
  }
  for (int k = 0; k < b->nleg; k++) {
    Leg* g = &b->leg[k];
    double kn = q[b->jq[g->knee]], str = e->ctx[2 + g->side];
    if (!nfoot[k]) {
      if (e->air[k] == 0 && b->nleg == 2) e->over[k] = nfoot[1 - k] ? e->contact_t[1 - k] : 0;  // both feet were loaded this long: the weight was shifted, not hopped
      cost += P[P_c_lift] * gate * clampd((fmin(d->site_xpos[3 * g->heel_site + 2], d->site_xpos[3 * g->toe_site + 2]) - b->sole0[k] - e->gl[k] - (1 + 0.6 * e->rough) * P[P_lift_free]) / 0.08, 0, 1.5);  // a zombie shuffles, it does not march
      airborne++;
      const mjtNum *hp = d->xpos + 3 * g->thigh, *kp = d->xpos + 3 * m->body_parentid[g->foot];
      double tl = fmax(sqrt(sq(kp[0] - hp[0]) + sq(kp[1] - hp[1]) + sq(kp[2] - hp[2])), 1e-3);
      e->tpk[k] = fmax(e->tpk[k], ((kp[0] - hp[0]) * dx + (kp[1] - hp[1]) * dy) / tl);  // sine of the thigh's forward swing
      e->air[k] += DT_CTRL; e->kpk[k] = fmax(e->kpk[k], kn); if (e->air[k] > 0.08) e->contact_t[k] = 0;
    } else {
      if (e->air[k] > 0.08 && gate > 0.5) {
        int other_ok = b->nleg < 2 || (nfoot[1 - k] && e->last_td != k);
        double kt = P[P_knee_target] * clampd(str, 0.3, 1), at = P[P_air_target] * (1 + P[P_air_span] * (0.5 - vig)) * clampd(1 + P[P_air_urge] * (1 - e->speed_cmd / fmax(e->base_speed, 0.05)), 0.75, 1.3);
        if (b->nleg == 2) at *= clampd(1 + P[P_limp] * (e->ctx[2 + b->leg[1 - k].side] - str), 0.7, 1.3);  // the weak leg swings long, the strong one hurries: a limp
        double through = clampd((e->tpk[k] + 0.15) / 0.5, 0, 1);  // the leg has to swing through, not just kick up behind
        cost += P[P_c_stopstep] * gate * halt;
        if (other_ok) r_gait += P[P_w_step] * (b->nleg == 2 ? 1 - P[P_ds_pay] * 0.7 * (1 - clampd(e->over[k] / fmax(P[P_ds_target], 0.02), 0, 1)) : 1) * gate * stepping * vgo * sq(clampd(e->air[k] / at, 0, 1)) * through * (0.1 + 0.9 * clampd(e->kpk[k] / kt, 0, 1))
                            * (b->nleg < 2 ? 1.0 : 0.15 + 0.85 * e->kema[1 - k]);  // a busy leg earns little while the other stays stiff
        if (b->nleg == 2 && e->last_td == 1 - k) cost += P[P_c_quick] * calm * (1 - 0.7 * e->rough) * gate * clampd(1 - (e->t - e->t_td) * DT_CTRL / (0.9 * (at + (0.6 + 0.4 * P[P_ds_pay]) * P[P_ds_target])), 0, 1);  // a shambler does not hurry
        e->t_td = e->t;
        double sc = clampd(e->kpk[k] / kt, 0, 1) * clampd(e->air[k] / (0.8 * at), 0, 1) * through;
        if (P[P_air_over] > 0) sc *= clampd(1 - (e->air[k] / at - P[P_air_over]) / 0.7, 0.3, 1);
        if (P[P_ds_target] > 0 && b->nleg == 2) sc *= 0.4 + 0.6 * clampd(e->over[k] / (P[P_ds_target] * (1.4 - 0.8 * vig)), 0, 1);
        e->kema[k] += 0.4 * ((other_ok ? sc : 0) - e->kema[k]);
        e->st[g->side == 0 ? S_steps_l : S_steps_r]++;
        e->st[g->side == 0 ? S_knee_l : S_knee_r] += e->kpk[k];
        e->st[g->side == 0 ? S_air_l : S_air_r] += e->air[k];
      }
      if (e->air[k] > 0.08) e->last_td = k;
      e->air[k] = 0; e->kpk[k] = 0; e->tpk[k] = -1; e->contact_t[k] += DT_CTRL;
      r_gait += P[P_w_stance] * gate * exp(-sq((kn - 0.3) / 0.25));
      const mjtNum* cv = d->cvel + 6 * g->foot;  // com-based spatial velocity; shift to the foot
      double r3[3], lin[3];
      mju_sub3(r3, d->xpos + 3 * g->foot, d->subtree_com + 3 * m->body_rootid[g->foot]);
      mju_cross(lin, cv, r3); mju_addTo3(lin, cv + 3);
      double sv = hypot(lin[0], lin[1]);
      slip += fmin(sv * sv / (sv + 0.08), 1.0);  // near-linear, so a slow skate still costs
    }
  }
  // the worse leg sets this one, so a stiff leg cannot hide behind a busy one; a leg that stops stepping loses its score
  for (int k = 0; k < b->nleg; k++) if (e->contact_t[k] > 0.9 && stepping > 0.5) e->kema[k] *= 0.96;
  if (b->nleg == 2) r_gait += P[P_w_both] * gate * stepping * vgo * fmin(e->kema[0], e->kema[1]);
  if (b->nleg && airborne == b->nleg) r_gait -= P[P_w_flight] * gate;
  if (b->nleg && P[P_w_stop] > 0) r_gait += P[P_w_stop] * gate * (1 - clampd(e->speed_cmd / 0.05, 0, 1)) * clampd(1 - hypot(v[b->rv], v[b->rv + 1]) / 0.6, 0, 1);  // slower is better all the way down, or it never finds out how to stop
  if (b->nleg && P[P_w_still] > 0) r_gait += P[P_w_still] * gate * (1 - clampd(e->speed_cmd / 0.1, 0, 1)) * (airborne == 0) * exp(-sq(e->vbar / 0.12));

  for (int k = 0; k < b->nleg; k++) if (!nfoot[k]) cost += 0.5 * gate * (1 - 0.8 * e->rough) * clampd((q[b->jq[b->leg[k].knee]] - 1.15) / 0.5, 0, 1);  // no high kicks
  // ---- costs
  double tau2 = 0, pw = 0, pos = 0, qv = 0, lim = 0, qfree = P[P_qvel_free] * (0.6 + 0.6 * vig);
  for (int i = 0; i < na; i++) {
    double f = d->actuator_force[i], w = v[b->jv[i]];
    tau2 += sq(f / b->force0[2 * i + 1]); pw += fabs(f * w); pos += fmax(f * w, 0); qv += fmin(sq(fmax(fabs(w) - qfree, 0)), 100);
    double md = 0.5 * (b->lo[i] + b->hi[i]), hf = 0.5 * (b->hi[i] - b->lo[i]);
    lim += clampd((fabs(q[b->jq[i]] - md) / hf - 0.93) / 0.07, 0, 1);
  }
  tau2 /= na; qv /= na; pw /= b->weight;
  cost += (P[P_c_rate_down] + (P[P_c_rate] - P[P_c_rate_down]) * gate) * rate;
  cost += (P[P_c_tau_down] + (P[P_c_tau] - P[P_c_tau_down]) * gate) * tau2;
  cost += P[P_c_pow] * (0.3 + 0.7 * gate) * fmin(pw, 4);
  // Human effort: getting off the floor takes a person about 3-6 W per kg, their best jump 50-60. Beyond super_wkg it costs.
  // Work is summed over every physics step (one sample in four hid about a seventh of it). Walking takes far less than rising, so it has its own limit.
  (void)pos; e->pwr += (e->wpos / DT_CTRL / b->mass - e->pwr) * 0.5;
  double wfree = P[P_super_walk] > 0 ? P[P_super_wkg] + (fmin(P[P_super_walk], P[P_super_wkg]) - P[P_super_wkg]) * gate : P[P_super_wkg];
  cost += P[P_c_super] * fmin(sq(fmax(e->pwr / (wfree * (0.7 + 0.9 * vig)) - 1, 0)), 25);
  {  // the body's own weight may not be thrown up, nor dropped or rattled on the floor
    double jolt = fabs(comv - e->comv) / DT_CTRL / 9.81;
    e->comv = comv;
    if (e->t > 0) {
      if (b->crawler) cost += P[P_cr_rattle] * fmin(sq(fmax(jolt - 0.12, 0) / 0.3), 3);
      else {
        cost += P[P_c_slam] * fmin(sq(fmax(jolt - P[P_slam_free], 0)), 4);
        cost += P[P_c_com] * fmin(sq(fmax(comv - (P[P_com_slow] + (P[P_com_fast] - P[P_com_slow]) * vig), 0) / 0.2), 6);
      }
    }
  }
  if (b->necky >= 0 && b->neckx >= 0) {  // the head is heavy but it tries: not parked on the stops, and the player kept where the eyes can turn. A dead neck is excused.
    const mjtNum *hR = d->xmat + 9 * b->head, *hp = d->geom_xpos + 3 * b->head_geom;
    double can = clampd((e->ctx[4] - 0.15) / 0.2, 0, 1) * (b->crawler ? 0.5 : gate), lx = q[b->pxq] - hp[0], ly = q[b->pyq] - hp[1], lz = P[P_eye_z] + e->gp - hp[2], n = fmax(sqrt(lx * lx + ly * ly + lz * lz), 1e-6);
    double back = P[P_neck_back] + P[P_near_back] * clampd(2.0 - gap, 0, 1);  // in the lunge the head tips back while the trunk pitches forward
    double ny = q[b->jq[b->necky]], off = fmax(fmax(ny, P[P_neck_free] - back - ny), fabs(q[b->jq[b->neckx]]));
    double ex = (hR[0] * lx + hR[3] * ly + hR[6] * lz) / n, ey = (hR[1] * lx + hR[4] * ly + hR[7] * lz) / n, ez = (hR[2] * lx + hR[5] * ly + hR[8] * lz) / n;
    double yaw = fabs(atan2(ey, ex)), pit = asin(clampd(ez, -1, 1)), out = fmax(yaw - 0.73, fmax(pit - 0.54, -pit - 0.57)) - P[P_gaze_over];  // eyes turn 42 degrees sideways, 31 up, 33 down
    cost += P[P_c_neck] * can * clampd((off - P[P_neck_free]) / 0.25, 0, 1) + P[P_c_gaze] * can * clampd(out / 0.6, 0, 1);
  }
  e->st[S_pwr] += e->pwr; e->st[S_pwr_hi] += e->pwr > 15;
  cost += P[P_c_qvel] * qv;
  if (!b->crawler) {
    cost += P[P_c_ahead] * clampd(hn - e->hcred - 0.12, 0, 0.5);  // up sooner than its vigour allows
    for (int k = 0; k < b->nleg; k++)                            // stamping: a person lands with 1.1 to 1.3 body weights
      cost += P[P_c_stamp] * gate * fmin(sq(fmax((d->sensordata[b->leg[k].heel] + d->sensordata[b->leg[k].toe]) / b->weight - 1.35, 0)), 4);
  }
  cost += P[P_c_limit] * (0.2 + 0.8 * gate) * lim / na;  // joints parked on their stops
  cost += P[P_c_slip] * gate * slip;
  cost += P[P_c_lat] * gate * fmin(vlat * vlat, 1);
  cost += P[P_c_vz] * fmin(sq(fmax(head_vz - (0.4 + 1.5 * rate_up), 0)), 4);  // heaving itself up, not springing up
  if (P[P_c_kneel] > 0 && b->nleg && b->narm) {  // kneeling bolt upright with empty hands: the way up a fit man takes
    double kl = 0, ha = 0;
    for (int k = 0; k < b->nleg; k++) kl += floor_on(e, m->body_parentid[b->leg[k].foot]);
    for (int k = 0; k < b->narm; k++) ha += d->site_xpos[3 * b->arm[k].hand_site + 2] - e->gh[k] < 0.2 ? floor_on(e, m->site_bodyid[b->arm[k].hand_site]) : 0;
    cost += P[P_c_kneel] * clampd(kl / 0.15, 0, 1) * clampd((cR[8] - 0.45) / 0.3, 0, 1) * (1 - clampd(ha / 0.08, 0, 1));
  }
  if (down > 0) for (int k = 0; k < b->nleg; k++) cost += P[P_c_kick] * down * clampd(d->xpos[3 * b->leg[k].foot + 2] - e->gz - fmax(pz_, 0.25) - 0.2, 0, 0.6);  // no cartwheels
  if (b->nleg == 2) {
    double f[3];
    mju_sub3(f, d->xpos + 3 * b->leg[0].foot, d->xpos + 3 * b->leg[1].foot);
    double lat = fabs(R[1] * f[0] + R[4] * f[1] + R[7] * f[2]), fore = 0;
    (void)fore;
    double lim = b->hip_w + 0.16;
    cost += P[P_c_splay] * gate * sq(clampd(lat - lim, 0, 0.6));
    double dv = 0;
    for (int k = 0; k < 2; k++) dv += sq(q[b->jq[b->leg[k].hipx]]) + sq(q[b->jq[b->leg[k].hipz]]);
    cost += P[P_c_devi] * gate * dv;
  }
  e->tprog += clampd(vto, -1, 2) * DT_CTRL; e->task += veff * DT_CTRL;
  if (e->D > 0.02 && !b->crawler) r_track += P[P_w_climb] * gate * clampd(fmax(q[b->rq + 2] - pz_ - gz0, 0) / 0.01, 0, 1) * clampd(vto / 0.2, 0, 1);  // up onto something, on its feet, on its way
  if (P[P_w_clamber] > 0 && e->wall > 0) {
    double won = clampd((e->gz - gz0) / (DT_CTRL * 0.25), 0, 1), on = clampd(e->speed_cmd / 0.1, 0, 1);
    r_track += P[P_w_clamber] * e->wall * (on * clampd(vto / 0.25, -0.5, 1) * (1 - 0.6 * gate) + 1.5 * won);
  }
  double rew = r_height + r_track + r_face + r_look + r_lean + r_reach + r_hands + r_gait - cost;
  if (bad) rew = 0;

  // ---------------------------------------------------------------- bookkeeping
  // standing, not kneeling upright (which reaches 0.72-0.81 of head height): the pelvis has to be up and the feet loaded
  int up = b->crawler ? belly > 0.6 : (hn > 0.72 && upp > 0.7 && pn > 0.72);
  if (e->was_up && !up && (hn < 0.5 || b->crawler)) { e->falls++; e->was_up = 0; e->down_since = e->t; }
  else if (up && !e->was_up) {
    e->was_up = 1;
    if (e->down_since >= 0) { e->st[S_rise_n]++; e->st[S_rise_t] += (e->t - e->down_since) * DT_CTRL; }
  }
  e->t++;
  int tail = e->max_t - e->t < 100;  // last two seconds
  if (tail) e->up_tail += up / 100.0;
  int term = bad || (P[P_term_fall] > 0 && !b->crawler && (hn < 0.5 || pn < 0.4)), trunc = !term && e->t >= e->max_t;

  double* st = e->st;
  st[S_steps]++; st[S_gate] += gate; st[S_up] += up; st[S_v_toward] += vto; st[S_cmd] += veff; st[S_touch] += dist < b->touch_r;
  st[S_r_height] += r_height; st[S_r_track] += r_track; st[S_r_face] += r_face; st[S_r_look] += r_look; st[S_r_lean] += r_lean;
  st[S_r_reach] += r_reach; st[S_r_hands] += r_hands; st[S_r_gait] += r_gait; st[S_r_cost] -= cost; st[S_rew] += rew;

  size_t no = b->nobs;
  tone(e);
  p->rew[idx] = (float)rew;
  p->done[idx] = term ? 1 : trunc ? 2 : 0;
  if (term || trunc) {
    int ok = trunc && (b->crawler ? e->prog > 0.6 * e->asked : e->up_tail > 0.9);
    observe(e, p->tobs + idx * no); privileged(e, p->tpriv + (size_t)idx * NPRIV, hn, upc);
    st[S_eps]++; st[S_ep_falls] += e->falls; st[S_bad] += bad;
    st[S_ep_dist_ok] += dist < b->touch_r + 0.6;
    if (e->start_fallen) { st[S_ep_fallen]++; st[S_ep_fallen_ok] += ok; }
    else { st[S_ep_stand]++; st[S_ep_stand_ok] += ok; }
    if (b->nt && e->tkind) {  // harder ground once it copes: on its feet at the end and most of the way it was asked to come
      int got = (b->crawler ? 1 : e->up_tail > 0.6) && !bad && (e->tprog > 0.5 * e->task || dist < b->touch_r + 0.4);
      st[S_ep_t]++; st[S_ep_t_ok] += got; e->tl[e->tkind] = clampd(e->tl[e->tkind] + (got ? P[P_t_up] : -P[P_t_dn]), 0, 1);
      e->tlev = 0.2 * (e->tl[1] + e->tl[2] + e->tl[3] + e->tl[4] + e->tl[5]);
    }
    st[S_tlev] += e->tlev; st[S_tmax] += e->gmax;
    if (e->level_ep == 0 && (e->start_fallen || b->crawler)) {
      if (e->is_chr) { st[S_ep_chr]++; st[S_ep_chr_ok] += ok; } else { st[S_ep_test]++; st[S_ep_test_ok] += ok; }
    }
    if (P[P_assist] > 0 && (e->start_fallen || b->crawler) && !e->test_ep)
{ double* lv = e->is_chr ? &e->level_chr : &e->level; *lv = clampd(*lv + (ok ? -P[P_assist_dn] : P[P_assist_up]), 0, 1); }
    st[S_ep_level] += e->level; st[S_ep_lchr] += e->level_chr;
    env_reset(p, e);
    hn = (d->site_xpos[3 * b->head_site + 2] - e->gz) / b->head_rest; upc = d->xmat[9 * b->chest + 8];
  }
  observe(e, p->obs + idx * no);
  privileged(e, p->priv + (size_t)idx * NPRIV, hn, upc);
}

// ---------------------------------------------------------------- thread pool
enum { JOB_STEP, JOB_RESET };
static void run_job(Pool* p) {
  int i;
  while ((i = atomic_fetch_add(&p->next, 4)) < p->n)
    for (int k = i; k < i + 4 && k < p->n; k++) {
      if (p->job == JOB_STEP) env_step(p, k);
      else {
        Env* e = &p->env[k];
        env_reset(p, e);
        e->t = (int)(ru(e) * e->max_t * 0.9);  // desynchronise episode ends
        observe(e, p->obs + (size_t)k * e->b->nobs);
        privileged(e, p->priv + (size_t)k * NPRIV, 1, 1);
      }
    }
}
static void* worker(void* arg) {
  Pool* p = arg;
  uint64_t seen = 0;
  pthread_set_qos_class_self_np(QOS_CLASS_USER_INITIATED, 0);
  for (;;) {
    pthread_mutex_lock(&p->mu);
    while (p->gen == seen && !p->stop) pthread_cond_wait(&p->cv, &p->mu);
    seen = p->gen;
    int stop = p->stop;
    pthread_mutex_unlock(&p->mu);
    if (stop) return NULL;
    run_job(p);
    if (atomic_fetch_sub(&p->active, 1) == 1) {
      pthread_mutex_lock(&p->mu); pthread_cond_signal(&p->cv_done); pthread_mutex_unlock(&p->mu);
    }
  }
}
static void dispatch(Pool* p, int job) {
  p->job = job;
  atomic_store(&p->next, 0);
  atomic_store(&p->active, p->nt - 1);
  pthread_mutex_lock(&p->mu); p->gen++; pthread_cond_broadcast(&p->cv); pthread_mutex_unlock(&p->mu);
  run_job(p);
  pthread_mutex_lock(&p->mu);
  while (atomic_load(&p->active) > 0) pthread_cond_wait(&p->cv_done, &p->mu);
  pthread_mutex_unlock(&p->mu);
}

// ---------------------------------------------------------------- C API (ctypes)
Pool* zs_new(int n, int nthread, int nbody, const char** mjb, const int* env_body, uint64_t seed) {
  Pool* p = calloc(1, sizeof(Pool));
  p->n = n; p->nt = nthread < 1 ? 1 : nthread; p->nbody = nbody;
  memcpy(p->P, PDEF, sizeof PDEF);
  p->bodies = calloc(nbody, sizeof(Body*));
  for (int i = 0; i < nbody; i++) {
    p->bodies[i] = body_new(mjb[i]);
    if (!p->bodies[i]) return NULL;
    if (p->bodies[i]->nobs != p->bodies[0]->nobs || p->bodies[i]->nact != p->bodies[0]->nact) { fprintf(stderr, "zenv: bodies in one run need the same motors and sensors\n"); return NULL; }
  }
  p->env = calloc(n, sizeof(Env));
  for (int i = 0; i < n; i++) {
    Env* e = &p->env[i];
    e->b = p->bodies[env_body[i]];
    e->m = mj_copyModel(NULL, e->b->m);
    e->d = mj_makeData(e->m);
    e->level = e->level_chr = 1.0; e->tlev = 0.1; for (int k = 0; k < 6; k++) e->tl[k] = 0.1; e->pd_scale = 1.0; e->touch_scale = 1.0;
    rseed(e, seed * 1000003ULL + i);
  }
  pthread_mutex_init(&p->mu, NULL); pthread_cond_init(&p->cv, NULL); pthread_cond_init(&p->cv_done, NULL);
  p->th = calloc(p->nt, sizeof(pthread_t));
  for (int i = 1; i < p->nt; i++) pthread_create(&p->th[i], NULL, worker, p);
  return p;
}
void zs_free(Pool* p) {
  pthread_mutex_lock(&p->mu); p->stop = 1; pthread_cond_broadcast(&p->cv); pthread_mutex_unlock(&p->mu);
  for (int i = 1; i < p->nt; i++) pthread_join(p->th[i], NULL);
  for (int i = 0; i < p->n; i++) { mj_deleteData(p->env[i].d); mj_deleteModel(p->env[i].m); }
  free(p->env); free(p->th); free(p);
}
int zs_nparam(void) { return NP; }
const char* zs_param_name(int i) { return PNAME[i]; }
double zs_param_default(int i) { return PDEF[i]; }
void zs_set_param(Pool* p, int i, double v) { p->P[i] = v; }
int zs_nstat(void) { return NS; }
const char* zs_stat_name(int i) { return SNAME[i]; }
int zs_nact(Pool* p) { return p->bodies[0]->nact; }
int zs_nobs(Pool* p) { return p->bodies[0]->nobs; }
int zs_npriv(Pool* p) { (void)p; return NPRIV; }
int zs_nctx(void) { return NCTX; }
void zs_reset(Pool* p, float* obs, float* priv) { p->obs = obs; p->priv = priv; dispatch(p, JOB_RESET); }
void zs_step(Pool* p, const float* act, float* obs, float* priv, float* rew, uint8_t* done, float* tobs, float* tpriv) {
  p->act = act; p->obs = obs; p->priv = priv; p->rew = rew; p->done = done; p->tobs = tobs; p->tpriv = tpriv;
  dispatch(p, JOB_STEP);
}
void zs_stats(Pool* p, double* out) {  // summed over environments since the last call; out[nstat * nbody]
  memset(out, 0, sizeof(double) * NS * p->nbody);
  for (int i = 0; i < p->n; i++) {
    int bi = 0;
    while (p->bodies[bi] != p->env[i].b) bi++;
    for (int k = 0; k < NS; k++) out[bi * NS + k] += p->env[i].st[k];
    memset(p->env[i].st, 0, sizeof p->env[i].st);
  }
}
void zs_set_chr(Pool* p, int body, const double* v) { memcpy(p->bodies[body]->chr, v, sizeof(double) * 12); p->bodies[body]->has_chr = 1; }
void zs_set_levels_chr(Pool* p, double v) { for (int i = 0; i < p->n; i++) p->env[i].level_chr = v; }
double zs_mean_level_chr(Pool* p) { double s = 0; for (int i = 0; i < p->n; i++) s += p->env[i].level_chr; return s / p->n; }
void zs_levels(Pool* p, double* out) { for (int i = 0; i < p->n; i++) out[i] = p->env[i].level; }
void zs_set_levels(Pool* p, const double* in) { for (int i = 0; i < p->n; i++) p->env[i].level = in[i]; }
// debugging / parity: copy one environment's state out
void zs_peek(Pool* p, int i, double* qpos, double* qvel, double* ctx, double* prev, double* warm, double* misc) {
  Env* e = &p->env[i];
  memcpy(qpos, e->d->qpos, sizeof(double) * e->m->nq); memcpy(qvel, e->d->qvel, sizeof(double) * e->m->nv);
  memcpy(ctx, e->ctx, sizeof e->ctx); memcpy(prev, e->prev, sizeof(double) * e->b->nact);
  memcpy(warm, e->d->qacc_warmstart, sizeof(double) * e->m->nv);
  misc[0] = e->speed_cmd; misc[1] = e->vx; misc[2] = e->vy; misc[3] = e->cap; misc[4] = e->m->geom_friction[3 * e->b->floor]; misc[5] = e->strength_ep;
  misc[6] = e->level_ep; misc[7] = e->t;
  misc[8] = e->arm0[0]; misc[9] = e->arm0[1]; misc[10] = e->spine; misc[11] = e->slack; misc[12] = e->stun; misc[13] = e->tall; misc[14] = e->stun_s; misc[15] = e->stoop; misc[16] = e->bent ? e->side_t : 0; misc[17] = e->feeble;
}
void zs_drive(Pool* p, int i, double* v3) { Env* e = &p->env[i]; v3[0] = e->vx; v3[1] = e->vy; v3[2] = e->cap; }
void zs_set_tlev(Pool* p, double v) { for (int i = 0; i < p->n; i++) { double x = clampd(v + 0.15 * (ru(&p->env[i]) - 0.5), 0, 1); p->env[i].tlev = x; for (int k = 0; k < 6; k++) p->env[i].tl[k] = x; } }
void zs_set_tlk(Pool* p, int k, double v) { for (int i = 0; i < p->n; i++) p->env[i].tl[k] = clampd(v + 0.15 * (ru(&p->env[i]) - 0.5), 0, 1); }
double zs_mean_tlk(Pool* p, int k) { double s = 0; for (int i = 0; i < p->n; i++) s += p->env[i].tl[k]; return s / p->n; }
double zs_mean_tlev(Pool* p) { double s = 0; for (int i = 0; i < p->n; i++) s += p->env[i].tlev; return s / p->n; }
// pieces of one world (x y z, quaternion, half sizes) and its felt heights, for pictures and parity
int zs_terrain(Pool* p, int i, double* out, double* scan, double* ref) {
  Env* e = &p->env[i]; int n = e->b->nt;
  for (int k = 0; k < n; k++) { memcpy(out + 10 * k, e->tp[k], 24); memcpy(out + 10 * k + 3, e->tq[k], 32); memcpy(out + 10 * k + 7, e->b->tsz[k], 24); }
  memcpy(scan, e->scan, sizeof e->scan); memcpy(scan + NSCAN, e->sole, sizeof e->sole); ref[0] = e->gz; ref[1] = e->gp; ref[2] = e->D; ref[3] = e->tkind; return n;
}
