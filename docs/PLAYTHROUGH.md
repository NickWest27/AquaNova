# Sea Trials play-through check (2026-12-23)

Script: `python3 tools/playthrough_flow.py` (about 8 minutes). It plays the logbook from a fresh game to "commissioned": every mission, steps completed by the ship's own state and screens where practical. It then tries fringe cases: at sea before the orders are accepted, a reload mid-lesson, a revert.

**Not driven through the screens** (covered elsewhere or set directly): sign-in and Dry Dock (`dry_dock_opening_test`, `intake_test`), First Contact's pin and call (`tutorial_test`), Remora's dive and lab work, the report upload (event sent), the trials speeds (values set).

## Fixed
1. **The Tests' drive check ticked itself.** Leaving Engineering in the plant lesson set the same flag. It now counts only while that step is open.
2. **SYS already on your desk did not count.** If the desk already showed SYS when the fault appeared, nothing happened until you tapped it again.
3. **Lesson text pointed to the SNR page**, which tablet has removed from the desk.
4. **ARIA said the ledge is "16 miles south"** while the ship was 100 miles south. It now says "south of Woods Hole, on our way home".
5. **The listening freighter could stay unheard** in a noisy sea. After 15 game minutes unheard she is placed nearer and louder (three steps).
6. **A revert kept the old freighter**, already identified.

## Needs an owner decision (recommendation first)
1. **Listening can start during the Helm Lesson** if you plot a course before you clear the channel. Recommend: start Listening only after the Helm Lesson.
2. **The plant lesson starts only after Listening completes.** If Listening is skipped, the repair lesson never comes. Recommend: also start it on arrival in the trials area.
3. **First Survey is never started** in this logbook (no mission or mail starts it). Recommend: remove it from the Sea Trials logbook.
4. **Charting a Course still has "open the Sensors station"**, which is already done by then and ticks at once. Recommend: remove the step.
5. **Sleeping during the last plant step** lets A.R.I.A send the repair team, which completes the lesson. Recommend: accept it (the rule is "while he is awake").
6. **Fixing the fan before looking at SYS** leaves Doyle saying it is amber. Recommend: accept it (hard to do by accident).

The related tests (33, via `run_all.py`) and the smoke test pass with these fixes.

## Old script
`tools/trials_flow.py` was already failing (it expects the Sea Trials before they were split in two). It is not part of `run_all.py`. Recommend: delete it; this script replaces it.
