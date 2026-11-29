# WARD-13 Academic Edition

The Academic Edition is a local browser game for NURS 311 Pathophysiology and Pharmacology. It shares the hospital artwork, atmosphere, and N.U.R.S.E./Tavi recordings from the cinematic campaign. The starter material is original, provisional general nursing education pending review against faculty sources. Clinical scenarios are fictional and intended for study.

## Play and study

Run these commands from the repository root and open [the Academic Edition](http://127.0.0.1:8000/academic/) in a browser.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Keep the server running while playing. Use the same browser, host and port when returning so the browser can find your saved state. A private browsing session or a browser that blocks local storage may discard progress. On a physical iPhone the loopback address refers to the phone. A development server accessible on the local network is required for that test. Serve a clean working copy with the starter content when doing networked testing. Import personal course files through the local file picker.

| Mode | Use it for |
| --- | --- |
| Guided review | Study selected material with explanations and hints. |
| Story campaign | Investigate the ward in a bounded run of scenes, clinical decisions and puzzles. |
| Exam simulation | Practice under an imported blueprint, using faculty-verified questions by default. |
| Nightmare | Attempt more challenging questions within a study run. |
| Weak topics | Revisit weak concepts using different scenarios where available. |
| Custom | Choose domains and configure a focused study session. |

The horror controls are separate from the study settings. Adjust voice volume and intensity or turn off jump scares before playing. Clinical cases and puzzle actions can be completed at your own pace. The report separates first responses from later retries and records self-reported confidence. In study modes, red indicates an incorrect response or a correct guess, yellow indicates a correct recognition, and green requires unassisted demonstrated understanding across distinct cases. Treat these colors as study signals for choosing what to practice next.

## Import a pack or blueprint

1. Save the pack as a UTF-8 `.json` file. In the study desk’s **Content library**, choose it under **Import or update a JSON content pack**.
2. Enable the imported pack in the library and select it under **Content pack** for your next session. When updating an existing pack, keep its `id` and increase its integer `version`. Preserve stable question, concept, case and step IDs for compatible changes.
3. For exam simulation, select the corresponding pack and choose **Import a JSON blueprint for this pack**. A blueprint controls selection. Verification comes from the individual questions. Compare the requested length with the eligible pool before starting.
4. Open **Study report** and use its export control to keep a structured JSON copy of your results. Browser saves and imports are local to the current browser and origin. Import instructor-supplied files locally and keep them outside the public checkout.

Changes to a tested clinical objective or to a task’s meaning require a new stable question ID. Keep the concept ID for a genuine alternate scenario measuring the same concept. Use a new concept ID when the learning objective has changed. Use stable medication and disorder labels so their report history remains grouped. Changing case step IDs can affect in-progress case compatibility. Finish an active case before replacing its graph.

## How the edition is organized

The data pack owns topics, questions, variants, lab data, clinical case graphs and classification puzzle content. The study engine validates that data, selects questions, tracks responses and rewards, and advances case graphs. The academic app manages the study desk, active session and report views. Campaign rooms, evidence sequences, ending choices, and audio presentation live separately from the educational data. The study desk filters modules within a pack. A module shipped as its own pack can also be enabled, disabled, and revised independently in the content library.

The Treatment Room, Medical Records, and Observation Four have enough space in the current narrative to support medication safety, endocrine cases, and renal monitoring. A dialysis unit would add a recognizable setting for access checks, fluid-removal clues, and longitudinal monitoring. An endocrine lab would make dynamic hormone feedback and specimen comparison more visible. Both are candidates after the starter content is playable and the instructional cases are reviewed. The pack format works with the current rooms and supports those future environments without mapping topics to rooms.

## Author packs with another ChatGPT agent

Give the agent the [content-pack JSON Schema](../academic/schema/content-pack.schema.json), the [minimal example module](../academic/schema/example-module.json), and the [bundled starter pack](../academic/packs/general-nursing.json). Ask it to produce draft JSON for one module at a time and use the following brief.

> Produce only JSON conforming to the WARD-13 academic content-pack schema. Keep IDs stable across compatible revisions. Use the exact topic IDs from the target pack and the current naming convention for subdomain and concept IDs. Write original single-best-answer questions, using select-all-that-apply only when several options are independently appropriate. Give each concept fresh patient scenarios with distinct IDs and the same concept/variant grouping. For each question provide the objective, difficulty, clinical stem, choices, correct choice indexes, explanation, hints, source provenance, verification state and exam relevance. Include lab units and reference intervals when they matter, and preserve the local policy-dependent nature of clinical care. For case graphs, include safe recovery paths, clear feedback, visible patient state and reassessment. Mark new drafts `provisional` with `examRelevant: false` when exam relevance is unconfirmed. Use references you can establish. Keep game rooms, art, dialogue and puzzle layout out of the pack.

- **Scope.** Use the blueprint and authorized faculty material to define learning objectives. Ask a knowledgeable human to review clinical correctness, distractors, source provenance, and exam scope before promoting a question to `verified`. Clinical review and blueprint relevance are separate decisions.
- **Provenance.** Cite identifiable, relevant sources for the reasoning in each item. Keep the course handouts, protected slides, actual exam items, patient details, and student records out of pack files and Git.
- **Variants.** Change patient context, data or competing explanations while preserving the learning objective. Avoid a clone with only the answer order changed. The game shuffles displayed choices independently of authoring order.
- **Cases.** Use steps to guide assessment, interpretation, action and reassessment. Provide patient-state feedback at each meaningful transition. A clinical response can change simulated patient state. A story outcome remains part of the separate campaign.

### File structure

| Field | How to use it |
| --- | --- |
| `schemaVersion`, `id`, `version` | Use `schemaVersion: 1`, a lowercase ID, and an integer revision starting at `1`. A separate pack can hold a separately managed educational module. |
| `topics` | Declare each domain with a stable `id` and a readable `label`. Multiple questions and modules can use the same topic. |
| `challenges` | Store question content and metadata. `topicId` names a declared topic, `subdomain` refines it, `concept` groups a learning objective, and `medications` and `disorders` drive report categories. |
| `correctChoices` | Write one zero-based index for single-best-answer or multiple indexes for select-all. Include at least one distractor. |
| `references`, `verification`, `examRelevant` | Give each item at least one reference, a verification state, and an explicit exam-relevance flag. |
| `labs` | Each entry has `name`, `value`, and `range`. Include units in the value and reference range. |
| `cases` | Link each step to a challenge by `challengeId`. `success` names a single next step, a list of available next steps, or `complete`. `retry` can direct the learner to a recovery step. Finish every normal route at `complete`. |
| `puzzles` | Define a clinical classification task with stable group and item IDs. Each item has one `group` matching an ID in `groups`. Include source references, verification status, and a rationale for the grouping. |

Use lowercase letters and digits, with hyphens between words, for pack, topic, concept, variant, question, case, and step IDs. Keep the authoring schema and a passing starter pack handy when generating larger modules.

## Validate before importing

```sh
# Check the included packs.
node academic/tools/validate-packs.mjs

# Check your local draft or blueprint.
node academic/tools/validate-packs.mjs /path/to/draft-pack.json
node academic/tools/validate-packs.mjs --blueprint /path/to/draft-pack.json /path/to/blueprint.json

# Run the automated study engine tests.
node --test academic/tests/*.test.js
```

The CLI uses the same validator as the browser import and checks relationships between topics, questions and case steps. JSON Schema describes the file shapes. Clinical accuracy, fidelity to your faculty's exam blueprint, and source rights require separate review.

The [blueprint JSON Schema](../academic/schema/blueprint.schema.json) describes the selection settings. Weights are relative priorities and a weight of `0` excludes that topic. Use `topics` and `excludeTopics` for domain coverage, `modules` and `excludeModules` for submodule coverage, `excludeConcepts` and `excludeChallenges` for omissions, `formats` for question formats, and `length` for exam size. Module filters use the exact case-sensitive `module` field or the item's `subdomain` when the item has no `module`. Set `includeProvisional: false` for faculty-aligned simulation. `examRelevantOnly: true` additionally limits selection to questions marked relevant by the pack editor. The [blueprint template](../academic/schema/example-blueprint.json) intentionally selects no items from the provisional starter pack. It can be reused once faculty-verified questions are available.

The engine samples a bounded question queue from the enabled content. A long imported bank can exceed the storage allowance of a browser even when selection remains fast. Retain the source JSON files and export study results regularly.

## Test coverage and device checks

The [Academic QA workflow](../.github/workflows/academic-smoke.yml) validates the shipped packs and runs engine and browser tests. The browser suite uses Chromium and WebKit in automated browser contexts at desktop and narrow mobile viewports. To run it locally, install Playwright and the browser engines for the `academic` directory, then run the test entry point.

```sh
npm --prefix academic install --no-save --no-package-lock playwright@1.56.1
(cd academic && npx playwright install chromium webkit)
node academic/tests/browser.mjs
BROWSER_ENGINE=webkit node academic/tests/browser.mjs
```

On a physical iPhone with Safari, check audio after a tap, VoiceOver reading order, touch inputs, dialog focus, and local-save resume. Desktop keyboard and reduced-motion checks are also useful with the player's browser and accessibility settings.
