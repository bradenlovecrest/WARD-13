export const chapter = {
  id: '0013-discharge',
  version: 1,
  title: 'The 00:13 Discharge',
};

export const complexityLevels = {
  civilian: { label: 'Civilian · General horror', available: true },
  foundations: { label: 'Foundations', available: false },
  nursing: { label: 'Nursing · Undergraduate', available: true },
  nightmare: { label: 'Nightmare Clinical', available: false },
};

export const rooms = {
  station: {
    name: 'Nurses’ Station',
    art: '../playtest/cinematic-episode/assets/n316-firstwing-station.webp',
    line: 'One handoff to verify. The system has already marked it complete, which should save us an extraordinary amount of time.',
    description: 'A cup moves behind the glass. The census declares the room empty.',
    objects: [
      ['census', 'Discharge monitor', 76, 45],
      ['carbon', 'Carbon handoff', 56, 70],
      ['call', 'Local call panel', 22, 53],
      ['blind', 'Privacy blind', 38, 34],
    ],
  },
  records: {
    name: 'Medical Records',
    art: '../playtest/visual-lab-realistic/assets/records-v13.webp',
    line: 'The Directorate says every patient is accounted for.',
    description: 'The printer is warm. It has been feeding the same folded strip into the tray.',
    objects: [
      ['relay', 'Replay terminal', 69, 47],
      ['tray', 'Manual verification tray', 44, 68],
      ['stamp', 'Certification stamp', 26, 51],
    ],
  },
  treatment: {
    name: 'Treatment Room',
    art: '../playtest/cinematic-episode/assets/n316-firstwing-cart.webp',
    line: 'The trace was moving when I checked.',
    description: 'A disconnected test cart keeps running beside the observation partition.',
    objects: [
      ['fixture', 'Diagnostic cart', 50, 48],
      ['sleeve', 'Medication sleeve', 67, 64],
      ['reference', 'Pocket reference', 34, 54],
      ['intercom', 'Partition intercom', 80, 32],
    ],
  },
  observation: {
    name: 'Observation Four',
    art: '../playtest/cinematic-episode/assets/n316-firstwing-observation.webp',
    line: 'The census still says the bed is clear. … I can see the bed.',
    description: 'The cup is caught between the mattress and the rail. There is someone holding it.',
    objects: [
      ['patient', 'Approach the patient', 53, 61],
      ['wristband', 'Read the wristband', 60, 46],
      ['monitor', 'Bedside monitor', 75, 42],
      ['pocket', 'Handoff pocket', 30, 68],
      ['printer', 'Independent printer', 20, 39],
    ],
  },
};

export const equipment = {
  effect: { name: 'Trace A', stamp: '00:01', before: '16', after: '16' },
  live: { name: 'Trace B', stamp: 'Current', before: '72', after: '84' },
};

export const evidence = {
  census: ['00:13 census entry', 'Central census: R. Vale discharged. No witnessed exit attached.'],
  baseline: ['00:04 signed handoff', 'R. Vale was awake, conversational and breathing without visible effort.', 'R. Vale was alert and conversant. Directly observed respirations 16/min at 00:04.'],
  call: ['Independent call trace', 'The local panel traces a call to Observation Four while the central ward reports it clear.'],
  cup: ['Cup behind the glass', 'A hand moved the cup within reach of the bed. The station sightline cannot establish identity.'],
  strip: ['Relay event strip', '00:01 input interrupted. 00:13 certification generated. Both entries are on the local relay clock.'],
  manual: ['Manual verification sheet', 'A witnessed bench test reproduces NO REPORT on local input and CLEAR on the central output at the same point in the replay.'],
  certification: ['Certification provenance', 'At 00:13 the central output certified CLEAR while the local source supplied NO REPORT. The central record alone cannot establish a witnessed discharge.'],
  mark: ['Authorization impression', 'A repeated machine impression. It identifies no individual author.'],
  stale: ['Respiratory trace sample', 'The respiratory trace repeats a sample last captured at 00:01 while another channel continues to update.'],
  medication: ['Signed medication sleeve', 'A sedating analgesic was documented as given before the 00:04 handoff. The central summary omits it. The sleeve supplies no evidence of the precise cause of the current change.'],
  intercom: ['Interrupted speech', 'A person starts speaking, trails off, and knocks a cup against a rail. The intercom alone does not identify them.'],
  band: ['Bedside wristband', 'The band names R. Vale. The responder still needs to verify the identifiers.'],
  bedside: ['Direct bedside observation', 'The patient responds briefly to voice and is breathing slowly and shallowly, unlike the handoff.', 'R. Vale briefly responds to voice. Direct observation finds shallow respirations at 8/min.'],
  oxygen: ['Current oxygen channel', 'The current oxygen indicator looks reassuring while the patient is already receiving oxygen. It measures something different from breathing.', 'The live oxygen channel shows SpO₂ 96% on prescribed supplemental oxygen. It does not directly measure adequacy of ventilation.'],
  statement: ['N.U.R.S.E. on the record', 'N.U.R.S.E. repeats that the census calls the room clear, then acknowledges seeing the occupied bed. Her statements are not independent clinical observations.'],
  reassessment: ['Direct reassessment', 'After the responder begins support, Vale is easier to rouse and breathing more regularly. Monitoring continues.', 'After response-team support, Vale is easier to rouse and the directly observed respiratory rate is 12/min. Continued monitoring and handoff are required.'],
  identity: ['Verified current identity', 'The responder independently verifies two identifiers against R. Vale’s wristband and records that Vale is present after 00:13.'],
  comparison: ['Reconciled medication records', 'The signed local medication sleeve documents earlier exposure and the current central summary omits it. This supports a possibility, not a cause.'],
};

export const objects = {
  census: { detail: 'CERTIFIED 00:13 · No exit witness attached.', evidence: ['census'] },
  carbon: { detail: 'The top sheet has been taken. Angled light brings up the signed carbon.', evidence: ['baseline'] },
  call: { detail: 'The local lamp answers your touch. Its address reads Observation Four.', evidence: ['call'] },
  blind: { detail: 'A hand slides the cup a few centimeters. Then it waits.', evidence: ['cup'] },
  relay: { detail: 'A bench replay. Compare what the relay received with what the census issued.' },
  tray: { detail: 'A signed offline record and an independent bench test are tucked under the tray.', evidence: ['strip', 'manual'] },
  stamp: { detail: 'The impression is legible. The person behind it is not.', evidence: ['mark'] },
  fixture: { detail: 'The isolated fixture cannot affect a patient. Select one trace and run the test fixture.' },
  sleeve: { detail: 'The paper sleeve is signed. Its administration entry is missing from the central summary.', evidence: ['medication'] },
  reference: { detail: 'A pulse oxygen reading measures oxygenation. Check breathing and responsiveness directly. A reassuring oxygen value can coexist with inadequate ventilation.' },
  intercom: { detail: '“Could you…” A cup knocks once. The line stays open.', evidence: ['intercom'] },
  patient: { detail: '“I put it down so you’d hear.” The patient keeps a hand on the cup. “My sister brings the blue one. Will you tell her where I am?”', evidence: ['bedside'] },
  wristband: { detail: 'The wristband is still on. The discharge screen lists no handoff witness.', evidence: ['band'] },
  monitor: { detail: 'The oxygen channel updates. The displayed breathing trace moves in exactly the same pattern.', evidence: ['oxygen', 'statement'] },
  pocket: { detail: 'The back pocket holds a copy of the earlier handoff and the signed cart copy.', evidence: ['baseline', 'medication'] },
  printer: { detail: 'The independent printer can request a relay audit. The backing paper curls under its tray.', evidence: ['census', 'strip'] },
};

export const convergence = {
  id: 'vale-observation-four',
  boards: {
    institutional: [
      { id: 'record', label: 'Which statement needs correction?', need: ['census', 'statement'] },
      { id: 'source', label: 'What undermines the certification?', need: ['certification'], corroboration: ['strip', 'manual'] },
      { id: 'person', label: 'What establishes who is here now?', need: ['identity'], corroboration: ['band'] },
    ],
    civilian: [
      { id: 'change', label: 'Show what is happening at the bedside', need: ['bedside'], corroboration: ['baseline'] },
      { id: 'breathing', label: 'Show why the reassuring breathing display is unreliable', need: ['stale'], corroboration: ['oxygen'] },
      { id: 'context', label: 'Identify a possible contributor without claiming a cause', need: ['medication'], corroboration: ['comparison'] },
    ],
    nursing: [
      { id: 'change', label: 'Establish the change from the documented baseline', need: ['baseline', 'bedside'] },
      { id: 'breathing', label: 'Distinguish stale ventilation information from live oxygenation', need: ['stale', 'oxygen'] },
      { id: 'context', label: 'Reconcile both medication records and bound the inference', need: ['comparison'], corroboration: ['medication'] },
    ],
  },
};
