
export type AppScreen = 'home' | 'arcade' | 'improv' | 'study-map' | 'study-game' | 'settings';

export interface NotePosition {
  string: number; // 4 (A2), 3 (D3), 2 (A3), 1 (E4)
  fret: number;   // 0 to 12
}

export type NoteStatus = 'default' | 'target' | 'safe' | 'chord-tone' | 'hit' | 'miss' | 'root';

export interface NoteState {
  position: NotePosition;
  status: NoteStatus;
  label?: string;
}

export type GameMode = 'FIND_NOTE' | 'FIND_INTERVAL' | 'BUILD_TRIAD';

export interface ArcadeState {
  score: number;
  streak: number;
  timeLeft: number;
  
  // Game Logic
  mode: GameMode;
  targetNoteNames: string[]; // List of valid target notes (e.g., ['D', 'F#', 'A'] for a triad)
  targetLabel: string; // "Find 'A'", "Major 3rd", "Triad of D"
  rootNotePos?: NotePosition; // For Interval mode (to show the start point)
  
  // Player Input
  selectedNotes: string[]; // Track clicked notes for Triad mode
  
  level: number;
  isPlaying: boolean;
  feedbackMsg: string;
}

export type ImprovStep = 'MENU' | 'KEY_SELECT' | 'PLAYING';
export type ProgressionId = 'gaban_major' | 'seis_corrio_major' | 'gaban_minor' | 'corrio_minor';

export interface ProgressionDef {
  id: ProgressionId;
  name: string;
  category: 'Mayor' | 'Menor';
  steps: string[]; // e.g., ["V7", "V7", "I", "IV"]
}

export interface ImprovState {
  step: ImprovStep;
  isPlaying: boolean;
  currentChord: string; 
  tempo: number;
  selectedProgressionId?: ProgressionId;
  selectedKey?: string; // e.g., "D", "G"
}

export interface GeometricPattern {
  id?: string;
  name?: string;
  tonic?: string;
  description?: string;
  notes?: NotePosition[];
  module?: string;
}

export interface ChordDefinition {
  name: string;
  notation: string; // e.g. "D-F#-A"
  codes: string[];  // e.g. ["d0", "c0", "b0", "a2"] based on d-c-b-a system
  explanation?: string; // Pedagogical text for the study mode
}

export type StudyCategory = 'major' | 'minor' | 'diminished';

export interface StudyLevel {
  id: number;
  title: string;
  subtitle: string;
  description: string;
  color: string;
  chords: ChordDefinition[];
  useFlats?: boolean; // Controls enharmonic spelling for the level
  category: StudyCategory;
}

export interface UserProfile {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
  email: string | null;
}
