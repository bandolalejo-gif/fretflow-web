
import { NotePosition, ChordDefinition, StudyLevel, StudyCategory, ProgressionDef } from './types';

export const BANDOLA_TUNING_NOTES = {
  4: 'A2',
  3: 'D3',
  2: 'A3',
  1: 'E4'
};

// --- LOGICA DE DIGITACION (SISTEMA d-c-b-a) ---
export const parseBandolaCode = (code: string): NotePosition => {
  const stringChar = code.charAt(0).toLowerCase();
  const fretVal = parseInt(code.slice(1), 10);
  
  let stringNum = 0;
  switch(stringChar) {
    case 'd': stringNum = 4; break;
    case 'c': stringNum = 3; break;
    case 'b': stringNum = 2; break;
    case 'a': stringNum = 1; break;
    default: stringNum = 0;
  }
  
  return { string: stringNum, fret: fretVal };
};

// --- DATA: ACORDES ABIERTOS (MUNDO 1) ---
export const OPEN_CHORDS: ChordDefinition[] = [
  { 
    name: 'Re Mayor (D) - Base', 
    notation: 'Posición Base', 
    codes: ['d0', 'c0', 'b0', 'a2']
  },
  { 
    name: 'Sol Mayor (G) - Subdominante', 
    notation: 'Subdominante', 
    codes: ['d2', 'c0', 'b2', 'a3']
  },
  { 
    name: 'La Mayor (A) - Dominante', 
    notation: 'Dominante', 
    codes: ['d0', 'c2', 'b4', 'a0']
  },
  { 
    name: 'Si Bemol (Bb) - Modal', 
    notation: 'Intercambio Modal', 
    codes: ['d1', 'c0', 'b1', 'a1']
  },
  { 
    name: 'Fa Mayor (F) - Relativo', 
    notation: 'Relativo', 
    codes: ['d3', 'c3', 'b0', 'a1']
  }
];

// --- GENERACION DE MUNDOS (SISTEMA CAGED / CONEXION) ---
const BASE_D_FORMS = [
  { form: 1, offsets: [0, 0, 0, 2] },
  { form: 2, offsets: [5, 4, 5, 5] },
  { form: 3, offsets: [5, 7, 9, 5] },
  { form: 4, offsets: [9, 7, 9, 10] },
  { form: 5, offsets: [12, 12, 9, 10] }
];

const FORM_INTERVALS: Record<number, number[]> = {
  1: [5, 1, 5, 3], // A, D, A, F#
  2: [1, 3, 1, 5], // D, F#, D, A
  3: [1, 5, 3, 5], // D, A, F#, A
  4: [3, 5, 3, 1], // F#, A, F#, D
  5: [5, 1, 3, 1]  // A, D, F#, D
};

const CIRCLE_OF_FIFTHS_RAW = [
  { root: 'C',  offset: -2, type: 'sharp' },
  { root: 'G',  offset: 5,  type: 'sharp' },
  { root: 'D',  offset: 0,  type: 'sharp' },
  { root: 'A',  offset: 7,  type: 'sharp' },
  { root: 'E',  offset: 2,  type: 'sharp' },
  { root: 'B',  offset: 9,  type: 'sharp' },
  { root: 'F#', offset: 4,  type: 'sharp' },
  { root: 'Db', offset: -1, type: 'flat' },
  { root: 'Ab', offset: 6,  type: 'flat' },
  { root: 'Eb', offset: 1,  type: 'flat' },
  { root: 'Bb', offset: 8,  type: 'flat' },
  { root: 'F',  offset: 3,  type: 'flat' }
];

const generateCurriculum = (): StudyLevel[] => {
  const levels: StudyLevel[] = [];
  let globalIdCounter = 1;

  levels.push({
    id: globalIdCounter++,
    title: 'MUNDO 1',
    subtitle: 'Acordes Abiertos',
    description: 'Domina las resonancias naturales de las cuerdas al aire.',
    color: 'text-yellow-400',
    chords: OPEN_CHORDS,
    category: 'major'
  });

  const SECTIONS = [
    { id: 'major', label: 'Mayor', formula: '1-3-5', colorFn: (type: string) => type === 'flat' ? 'text-blue-400' : 'text-primary' },
    { id: 'minor', label: 'Menor', formula: '1-b3-5', colorFn: () => 'text-purple-400' },
    { id: 'diminished', label: 'Disminuida', formula: '1-b3-b5', colorFn: () => 'text-rose-400' }
  ];

  SECTIONS.forEach(section => {
    CIRCLE_OF_FIFTHS_RAW.forEach((key) => {
      let useFlats = key.type === 'flat';
      if (section.id === 'minor' && ['C', 'G'].includes(key.root)) useFlats = true;
      else if (section.id === 'diminished' && ['C', 'G', 'D', 'A', 'E'].includes(key.root)) useFlats = true;

      const candidates = BASE_D_FORMS.map(base => {
        let newFrets = base.offsets.map(f => f + key.offset);
        const intervals = FORM_INTERVALS[base.form];
        
        newFrets = newFrets.map((fret, stringIndex) => {
          const interval = intervals[stringIndex];
          let modifier = 0;
          if (section.id === 'minor' && interval === 3) modifier = -1;
          else if (section.id === 'diminished') {
            if (interval === 3) modifier = -1;
            if (interval === 5) modifier = -1;
          }
          return fret + modifier;
        });

        const isOverrideCase = 
          (key.root === 'G' && base.form === 4) || 
          (key.root === 'B' && base.form === 2) || 
          (key.root === 'Bb' && base.form === 2) ||
          (key.root === 'F' && base.form === 5);

        const avg = newFrets.reduce((a, b) => a + b, 0) / 4;

        if (isOverrideCase) {
           if (avg > 6) newFrets = newFrets.map(f => f - 12);
        } else {
            if (avg < 1) { 
                if (Math.min(...newFrets) < 0) newFrets = newFrets.map(f => f + 12);
            } else if (avg > 11) { 
                if (Math.max(...newFrets) > 15) newFrets = newFrets.map(f => f - 12);
            }
        }
        
        if (Math.min(...newFrets) < 0) newFrets = newFrets.map(f => f + 12);

        const stringNames = ['d', 'c', 'b', 'a'];
        const newCodes = newFrets.map((f, i) => `${stringNames[i]}${f}`);
        const finalAvg = newFrets.reduce((a, b) => a + b, 0) / 4;

        return { formNumber: base.form, codes: newCodes, avgFret: finalAvg };
      });

      candidates.sort((a, b) => a.avgFret - b.avgFret);

      let preferredForm: number | null = null;
      if (key.root === 'G') preferredForm = 4;
      if (key.root === 'B') preferredForm = 2;
      if (key.root === 'Bb') preferredForm = 2;
      if (key.root === 'F') preferredForm = 5;

      let finalCandidateList = candidates;
      if (preferredForm !== null) {
        const idx = candidates.findIndex(c => c.formNumber === preferredForm);
        if (idx > -1) {
          const target = candidates[idx];
          const others = candidates.filter((_, i) => i !== idx);
          finalCandidateList = [target, ...others];
        }
      }

      const chords: ChordDefinition[] = finalCandidateList.map(c => ({
          name: `Forma ${c.formNumber}: ${key.root} ${section.label}`,
          notation: `${key.root} ${section.label}`,
          codes: c.codes
      }));

      levels.push({
        id: globalIdCounter,
        title: `MUNDO ${globalIdCounter}`,
        subtitle: `${key.root} ${section.label}`,
        description: `Triada ${section.label} (${section.formula}).`,
        color: section.colorFn(key.type),
        chords: chords,
        useFlats: useFlats,
        category: section.id as StudyCategory
      });
      
      globalIdCounter++;
    });
  });

  return levels;
};

export const STUDY_CURRICULUM = generateCurriculum();

// --- JAM SESSION CONSTANTS ---

export interface KeyDefinition {
  root: string;
  offset: number;
  label?: string; // Optional display label for UI (e.g. "F# / Gb")
}

export const CIRCLE_OF_KEYS: KeyDefinition[] = [
  { root: 'C', offset: 0 },
  { root: 'G', offset: 7 },
  { root: 'D', offset: 2 },
  { root: 'A', offset: 9 },
  { root: 'E', offset: 4 },
  { root: 'B', offset: 11 },
  { root: 'F#', offset: 6, label: 'F#/Gb' }, // Gb enharmonic label
  { root: 'Db', offset: 1 }, // C#
  { root: 'Ab', offset: 8 },
  { root: 'Eb', offset: 3 },
  { root: 'Bb', offset: 10 },
  { root: 'F', offset: 5 }, 
];

export const JAM_PROGRESSIONS: ProgressionDef[] = [
  { id: 'gaban_major', name: 'Gabán', category: 'Mayor', steps: ['V7', 'V7', 'I', 'I'] },
  { id: 'seis_corrio_major', name: 'Seis Corrio', category: 'Mayor', steps: ['V7', 'V7', 'I', 'IV'] },
  { id: 'gaban_minor', name: 'Gabán', category: 'Menor', steps: ['V7', 'V7', 'Im', 'Im'] },
  { id: 'corrio_minor', name: 'Corrio', category: 'Menor', steps: ['V7', 'V7', 'Im', 'IVm'] },
];

// Helper to get actual Chord Name from Key + Degree (Simple logic for Diatonic/Secondary Doms)
export const getChordFromKey = (keyRoot: string, degree: string): string => {
  const SHARPS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const FLATS  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
  
  // Normalize Key Root for Index Lookup (Standardize to Sharps for calculation offset)
  const NORM_TO_SHARPS: Record<string, string> = { 'Db':'C#', 'Eb':'D#', 'Gb':'F#', 'Ab':'G#', 'Bb':'A#', 'Cb': 'B' };
  const lookupRoot = NORM_TO_SHARPS[keyRoot] || keyRoot;
  const rootIdx = SHARPS.indexOf(lookupRoot);

  // Determine Output Scale (Flat vs Sharp) based on the Key Root
  // Use Flats for: F, Bb, Eb, Ab, Db, Gb/F# (optional, but let's stick to simple logic or context)
  // Standard Keys using Flats: F, Bb, Eb, Ab, Db, Gb, Cb.
  const FLAT_KEYS = ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'];
  const useFlats = FLAT_KEYS.includes(keyRoot);
  const SCALE = useFlats ? FLATS : SHARPS;

  // Offsets from Major Scale Root
  const intervals: Record<string, number> = {
    'I': 0, 'Im': 0,
    'IV': 5, 'IVm': 5,
    'V7': 7
  };
  
  const offset = intervals[degree] ?? 0;
  
  // Calculate index
  const chordRootIdx = (rootIdx + offset) % 12;
  const chordRoot = SCALE[chordRootIdx];
  
  // Add lowercase 'm' for minor chords
  if (degree.includes('m')) return chordRoot + 'm';
  if (degree.includes('7')) return chordRoot + '7';
  return chordRoot; // Major
};

// Helper to generate notes for highlight on the board dynamically
export const generateChordTones = (chordName: string): NotePosition[] => {
  // 1. Parse Chord (e.g., "Am", "F#7", "C")
  const isMinor = chordName.includes('m');
  const isDom7 = chordName.includes('7');
  let root = chordName.replace('m', '').replace('7', '');
  
  // Normalize flats to sharps for lookup
  const FLAT_TO_SHARP: Record<string, string> = { 'Db':'C#', 'Eb':'D#', 'Gb':'F#', 'Ab':'G#', 'Bb':'A#', 'Cb':'B' };
  if (FLAT_TO_SHARP[root]) root = FLAT_TO_SHARP[root];

  const CHROMATIC = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const rootVal = CHROMATIC.indexOf(root);

  // Define Intervals in semitones
  // Major: 0, 4, 7. Minor: 0, 3, 7. Dom7: 0, 4, 7, 10
  const intervals = [0, 7]; // Root and 5th always present
  if (isMinor) intervals.push(3);
  else intervals.push(4);
  
  if (isDom7) intervals.push(10);

  const validNotes: number[] = intervals.map(i => (rootVal + i) % 12);
  
  // Scan fretboard
  const positions: NotePosition[] = [];
  // Using NOTE_NAMES_BY_STRING from below
  for (let s = 1; s <= 4; s++) {
    const stringNotes = NOTE_NAMES_BY_STRING[s];
    for (let f = 0; f <= 12; f++) {
      const noteName = stringNotes[f];
      // Normalize note name for check
      let checkName = noteName;
      if (FLAT_TO_SHARP[checkName]) checkName = FLAT_TO_SHARP[checkName];
      
      if (validNotes.includes(CHROMATIC.indexOf(checkName))) {
        positions.push({ string: s, fret: f });
      }
    }
  }
  return positions;
};


// ... (Existing exports)

export const D_MAJOR_SCALE: NotePosition[] = [
  { s: 4, f: 0 }, { s: 4, f: 2 }, { s: 4, f: 4 }, { s: 4, f: 5 }, { s: 4, f: 7 }, { s: 4, f: 9 }, { s: 4, f: 10 }, { s: 4, f: 12 },
  { s: 3, f: 0 }, { s: 3, f: 2 }, { s: 3, f: 4 }, { s: 3, f: 5 }, { s: 3, f: 7 }, { s: 3, f: 9 }, { s: 3, f: 11 }, { s: 3, f: 12 },
  { s: 2, f: 0 }, { s: 2, f: 2 }, { s: 2, f: 4 }, { s: 2, f: 5 }, { s: 2, f: 7 }, { s: 2, f: 9 }, { s: 2, f: 10 }, { s: 2, f: 12 },
  { s: 1, f: 0 }, { s: 1, f: 2 }, { s: 1, f: 3 }, { s: 1, f: 5 }, { s: 1, f: 7 }, { s: 1, f: 9 }, { s: 1, f: 10 }, { s: 1, f: 12 },
].map(n => ({ string: n.s, fret: n.f }));

export const INTERVALS = [
  { semitones: 1, name: '2da Menor' }, { semitones: 2, name: '2da Mayor' },
  { semitones: 3, name: '3ra Menor' }, { semitones: 4, name: '3ra Mayor' },
  { semitones: 5, name: '4ta Justa' }, { semitones: 6, name: ' Tritono' }, 
  { semitones: 7, name: '5ta Justa' }, { semitones: 8, name: '6ta Menor' },
  { semitones: 9, name: '6ta Mayor' }, { semitones: 10, name: '7ma Menor' },
  { semitones: 11, name: '7ma Mayor' }, { semitones: 12, name: '8va Justa' }
];

export const DIATONIC_TRIADS_D_MAJOR = [
  { root: 'D',  quality: 'Mayor (I)', notes: ['D', 'F#', 'A'] },
  { root: 'E',  quality: 'Menor (ii)', notes: ['E', 'G', 'B'] },
  { root: 'F#', quality: 'Menor (iii)', notes: ['F#', 'A', 'C#'] },
  { root: 'G',  quality: 'Mayor (IV)', notes: ['G', 'B', 'D'] },
  { root: 'A',  quality: 'Mayor (V)', notes: ['A', 'C#', 'E'] },
  { root: 'B',  quality: 'Menor (vi)', notes: ['B', 'D', 'F#'] },
  { root: 'C#', quality: 'Dism (vii°)', notes: ['C#', 'E', 'G'] }, 
];

// Replaced static CHORD_TONES with dynamic generation in App.tsx using generateChordTones
export const CHORD_TONES: Record<string, NotePosition[]> = {
  // Legacy support just in case, but unused in new improv logic
  'D': [ {string:4, fret:5}, {string:3, fret:0}, {string:3, fret:4}, {string:2, fret:0}, {string:2, fret:5}, {string:1, fret:2}, {string:1, fret:5}, {string:1, fret:10} ],
  'G': [ {string:4, fret:10}, {string:3, fret:5}, {string:3, fret:9}, {string:2, fret:2}, {string:2, fret:10}, {string:1, fret:3}, {string:1, fret:7}, {string:1, fret:10} ],
  'A7': [ {string:4, fret:0}, {string:4, fret:4}, {string:3, fret:2}, {string:3, fret:7}, {string:2, fret:0}, {string:2, fret:4}, {string:1, fret:0}, {string:1, fret:3} ]
};

export const NOTE_NAMES_BY_STRING: Record<number, string[]> = {
  4: ['A','A#','B','C','C#','D','D#','E','F','F#','G','G#','A','A#','B','C'],
  3: ['D','D#','E','F','F#','G','G#','A','A#','B','C','C#','D','D#','E','F'],
  2: ['A','A#','B','C','C#','D','D#','E','F','F#','G','G#','A','A#','B','C'],
  1: ['E','F','F#','G','G#','A','A#','B','C','C#','D','D#','E','F','F#','G']
};

export const NOTE_NAMES_FLATS_BY_STRING: Record<number, string[]> = {
  4: ['A','Bb','B','C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B','C'],
  3: ['D','Eb','E','F','Gb','G','Ab','A','Bb','B','C','Db','D','Eb','E','F'],
  2: ['A','Bb','B','C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B','C'],
  1: ['E','F','Gb','G','Ab','A','Bb','B','C','Db','D','Eb','E','F','Gb','G']
};
