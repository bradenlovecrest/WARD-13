const rooms = [
  {
    id: 'station', cue: 'opening', title: 'Nurses’ Station',
    description: 'A discharge appears at 00:13. The shift clock stopped twelve minutes earlier.',
    evidence: 'A paper wristband still bears the missing admission number.',
    item: 'Admission wristband',
    puzzle: {
      title: 'Reconstruct the handoff',
      instructions: 'Arrange the entries from earliest to latest to locate the missing handoff.',
      steps: ['00:13 · Discharge certified', '00:01 · Ward feed interrupted', '00:04 · Wristband scanned'],
      answer: [1, 2, 0],
      alternative: '00:01 outage → 00:04 scan → 00:13 discharge. The scan places the patient in the ward after the outage.',
    },
  },
  {
    id: 'records', cue: 'records', title: 'Medical Records',
    description: 'A handwritten chart and its electronic copy tell two different stories.',
    evidence: 'The original note was signed before a Directorate credential overwrote the record.',
    item: 'Signed chart sleeve',
    puzzle: {
      title: 'Trace the audit trail',
      instructions: 'Start with the original clinical note, then trace the credentials and the resulting edit.',
      steps: ['Electronic discharge updated', 'Original observation signed', 'Directorate token accepted'],
      answer: [1, 2, 0],
      alternative: 'Original observation → token authorization → record edit. Preserve both versions for comparison.',
    },
  },
  {
    id: 'treatment', cue: 'treatment', title: 'Treatment Room',
    description: 'The cart is still warm. The medication record claims nothing was administered.',
    evidence: 'Two medication records carry different timestamps under the same chart number.',
    item: 'Medication audit card',
  },
  {
    id: 'observation', cue: 'observation', title: 'Observation Four',
    description: 'There is someone behind the glass. The census shows an empty bed.',
    evidence: 'Bedside observations and the wristband agree. The census entry does not.',
    item: 'Observation strip', scare: 'patient',
  },
  {
    id: 'mobility', cue: 'reflex', title: 'Reflex Theatre',
    description: 'A replay shows clinical equipment being moved before the camera went dark.',
    evidence: 'The equipment log connects the deleted observation to a Directorate access badge.',
    item: 'Equipment log',
  },
  {
    id: 'heent', cue: 'silent', title: 'Silent Gallery',
    description: 'The isolation-wing phone rings once, then a message prints without a call.',
    evidence: 'The original isolation record identifies the approval account that changed the narrative.',
    item: 'Isolation printout',
  },
  {
    id: 'audit', cue: 'directorate', title: 'Directorate Sublevel',
    description: 'The Directorate requests certification. An archived copy is waiting beside the terminal.',
    evidence: 'N.U.R.S.E. retained a copy of the unaltered record, independently of the live system.',
    item: 'Read-only archive key', scare: 'human',
  },
];

export function campaignRoom(index, count) {
  if (index === 0 || count <= 1) return rooms[0];
  if (count === 2) return rooms[index === 1 ? rooms.length - 1 : 0];
  return rooms[Math.round(index * (rooms.length - 1) / (count - 1))];
}

export function campaignEnding(disclosed) {
  return disclosed
    ? 'N.U.R.S.E. transmits the original records to an independent safety team. The elevator unlocks while the Directorate’s copy is still running.'
    : 'N.U.R.S.E. seals the original records in a read-only archive for the next shift. The Directorate can close the elevator, but it can no longer erase the admission.';
}
