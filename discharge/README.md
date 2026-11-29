# The 00:13 Discharge

A limited WARD-13 investigation slice. The prototype lives at **/discharge/**. It uses the tested Academic Edition presentation modules and its own versioned save. Its fictional formative observations are local and carry no grades, XP, or mastery.

## Play locally

From the **repository root** on the feature branch:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open http://127.0.0.1:8000/discharge/. To test from a physical iPhone, serve a clean checkout containing the prototype from a computer on trusted Wi-Fi. Replace the bind address with the computer’s Wi-Fi IP and open `http://COMPUTER-IP:8000/discharge/` in Safari. Keep the same URL for save/resume. Stop the server when finished. Keep private files outside the served folder.

Choose **Civilian** or **Nursing** before starting. **Settings** controls optional hints, intensity, the reflection, ambient sound, Tavi playback and volume. Audio starts after an interaction. Each numbered hotspot has an equivalent named button. The journal preserves discoveries, including source context, across reloads. **Call for clinical assistance** appears as soon as a concerning clue is perceived or Observation Four is entered.

## Walkthrough with spoilers

1. **Nurses’ Station.** Inspect the discharge monitor and carbon handoff. Open the privacy blind to see the cup move or trace the local call. Read the central monitor as a claim that will need corroboration.
2. **Medical Records.** On the replay terminal, select **00:13**, inspect both the local input and central output, and file the relay comparison. Alternatively, inspect the manual verification tray and compare its two records. Revisit the station after filing to see what the central screen has removed.
3. **Treatment Room.** Select and test Trace A and Trace B on the diagnostic cart. One reading remains at its old sample while the other reacts. Read the medication sleeve and intercom. Nursing players also preserve the two versions of the medication record together.
4. **Observation Four.** Call for clinical assistance whenever you have a concern, including immediately on arrival. Approach the patient for a direct observation. Reassess after support. Inspect the monitor for current oxygen information. Missed exhibits can be recovered from the handoff pocket, monitor service header, and independent printer. At the printer use **Request the backup audit**, then **File the relay comparison**.
5. **The Convergence.** In the clinical handoff, Civilian can link **Direct bedside observation**, **Respiratory trace sample**, and **Signed medication sleeve** to the three respective claims. Nursing must pair the signed baseline with the bedside observation, pair the stale trace with the current oxygen channel, and use the reconciled medication records. File after reassessment. Unsupported accounts preserve the exhibits and links for revision.
6. **Discharge correction.** Link the census entry and N.U.R.S.E.’s statement as the account to correct. Link certification provenance as the basis for doubting it, and verified current identity as evidence of who is present. The signed wristband observation may corroborate verified identity. It does not replace it.
7. **Ending.** Choose an independent witness or a sealed local archive. Turn the backing sheet over. The two choices have distinct receipts. Both end at the same unresolved 004 impression.

## Boundaries and review

- **Clinical.** A nursing educator should review the fictional baseline (16/min), direct shallow rate (8/min), reassessment (12/min), oxygen saturation (96% on prescribed supplemental oxygen), alertness trajectory, identity verification, student scope, acceptable escalation and reassessment order, handoff wording, and uncertainty about sedating analgesic exposure. The bench values are fictional instrument demonstrations. No medication or treatment is administered by the player.
- **Creative.** The relay proves the certification lacked a live source. It does not establish a perpetrator or continuous presence. Neither the 004 impression nor N.U.R.S.E.’s last line explains Patient 004. A later chapter must determine whether and how the two custody routes are honored.
- **Temporary presentation.** Existing room artwork and the compatible recorded Tavi orientation are reused. New lines appear as subtitles. The cup, printer slip, reflection, and signal sounds are temporary CSS and synthesized effects. The responder is represented by text and state changes. There is no full physiological simulation or expanded question bank.
- **Playtest target.** The polished chapter target is 25–35 minutes. This version omits padding and has not been timed with blind human playtesters. Test whether the earlier relay and cart discoveries make the bedside reveal feel earned. Physical iPhone Safari, VoiceOver, and listening checks remain distinct from the automated WebKit test.

## Developer checks

```sh
node --test discharge/tests/investigation.test.js
npm install --prefix discharge --no-save --no-package-lock playwright@1.56.1
(cd discharge && npx playwright install chromium webkit)
node discharge/tests/browser.mjs
BROWSER_ENGINE=webkit node discharge/tests/browser.mjs
```

The browser suite runs both presets and endings across phone and desktop viewports. Unit coverage includes early escalation, alternate evidence sources, unsupported reasoning, omitted reassessment, and save isolation. The adjacent Academic and legacy campaigns have their own regression suites.
