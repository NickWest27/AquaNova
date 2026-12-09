#!/usr/bin/env python3
"""Run every tools/*_test.py, one at a time (they use real timers: running them in parallel makes them flaky).
   python3 tools/run_all.py            all tests; exit 1 only if a test NOT in KNOWN_FAILING fails
   python3 tools/run_all.py bay aura   only tests whose name contains one of these words
A test listed in KNOWN_FAILING that now passes is reported as FIXED: take it off the list.
KNOWN_FAILING was taken on 2026-12-09 (docs/AUDIT.md section A). Most are old tests that look for screens that have changed.
"""
import subprocess, sys, glob, os, time
HERE = os.path.dirname(os.path.abspath(__file__))
LIMIT_S = 150
KNOWN_FAILING = {
    'ao_test',
    'aura_chase_test',
    'aura_speed_test',
    'analysis_test',
    'bugfix_1129_test',
    'bridge_test',
    'console_test',
    'cruise_test',
    'economy_test',
    'depthpad_test',
    'dock_sleep_test',
    'labels_test',
    'hlm_test',
    'limits_test',
    'main_display_test',
    'fit_test',
    'nav_view_test',
    'newgame_test',
    'notices_test',
    'ped_test',
    'quarters_screen_test',
    'pictures_test',
    'playtest_1203_test',
    'round_test',
    'route_console_test',
    'restart_test',
    'screen_test',
    'seafloor_test',
    'retro_bridge_test',
    'shiptour_test',
    'sonar_modes_test',
    'science_test',
    'site_survey_test',
    'sonar_test',
    'synth_test',
    'status_course_test',
    'tether_test',
    'tern_test',
    'tablet_test',
    'traffic_test',
    'transcript_test',
    'trigger_test',
    'sync_test',
    'transfer_test',
    'ui_test',
    'unlock_test'
}

def main():
    words = sys.argv[1:]
    tests = sorted(glob.glob(os.path.join(HERE, '*_test.py')))
    if words: tests = [t for t in tests if any(w in os.path.basename(t) for w in words)]
    new, fixed, t0 = [], [], time.time()
    for t in tests:
        n = os.path.basename(t)[:-3]
        try: rc = subprocess.run([sys.executable, t], capture_output=True, timeout=LIMIT_S).returncode
        except subprocess.TimeoutExpired: rc = 124
        known = n in KNOWN_FAILING
        tag = 'ok' if rc == 0 else 'known' if known else 'FAIL'
        if rc == 0 and known: fixed.append(n); tag = 'FIXED'
        if rc != 0 and not known: new.append(n)
        print(f'{tag:6}{n}', flush=True)
    print(f'\n{len(tests)} tests in {int(time.time() - t0)} s. New failures: {new or "none"}. Fixed (remove from KNOWN_FAILING): {fixed or "none"}')
    sys.exit(1 if new else 0)

if __name__ == '__main__': main()
