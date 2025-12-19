
import React, { useState, useEffect, useRef } from 'react';
import * as Tone from 'tone';
// --- NUEVOS IMPORTS ---
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore'; // <--- Para la base de datos
import { auth, db } from './services/firebase'; // <--- Tu archivo de configuración
import { AppScreen, NotePosition, NoteStatus, ArcadeState, ImprovState, GameMode, ChordDefinition, StudyLevel, StudyCategory, ProgressionId, UserProfile } from './types';
import { 
  BANDOLA_TUNING_NOTES, 
  D_MAJOR_SCALE, 
  CHORD_TONES, 
  NOTE_NAMES_BY_STRING, 
  INTERVALS, 
  DIATONIC_TRIADS_D_MAJOR,
  STUDY_CURRICULUM,
  JAM_PROGRESSIONS,
  CIRCLE_OF_KEYS,
  getChordFromKey,
  generateChordTones,
  parseBandolaCode 
} from './constants';
import Fretboard from './components/Fretboard';
import Leaderboard from './components/Leaderboard';



const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreen>('home');
  const [noteStates, setNoteStates] = useState<Map<string, NoteStatus>>(new Map());
  
  // --- STATE: USER AUTH ---
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
// Estado para el Ranking
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  // --- STATE: HIGH SCORE ---
  const [highScore, setHighScore] = useState<number>(0);



// --- EFFECT: AUTH LISTENER & DB SYNC ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        // 1. Guardar info del usuario
        setUser({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL,
          email: firebaseUser.email
        });

        // 2. BUSCAR PUNTAJE EN LA NUBE (Firestore)
        try {
          const docRef = doc(db, "users", firebaseUser.uid);
          const docSnap = await getDoc(docRef);

          if (docSnap.exists()) {
            setHighScore(docSnap.data().highScore || 0);
          } else {
            setHighScore(0);
          }
        } catch (error) {
          console.error("Error conectando a la base de datos:", error);
        }
      } else {
        // Modo Invitado (Sin usuario)
        setUser(null);
        const saved = localStorage.getItem('fretflow_highscore_guest');
        setHighScore(saved ? parseInt(saved, 10) : 0);
      }
      setIsAuthChecking(false);
    });

    return () => unsubscribe();
  }, []);

  // --- AUTH ACTIONS ---
  const handleLogin = async () => {
    if (auth) {
      // Login Real con Google (Maneja registro automático si es usuario nuevo)
      const provider = new GoogleAuthProvider();
      try {
        await signInWithPopup(auth, provider);
      } catch (error: any) {
        console.error("Fallo el inicio de sesión con Google", error);
        if (error.code === 'auth/popup-closed-by-user') {
          return;
        }
        alert("Error al iniciar sesión: " + error.message);
      }
    } else {
      alert("Firebase no está inicializado correctamente. Revisa la consola.");
    }
  };

  const handleLogout = async () => {
    if (auth) {
      try {
        await signOut(auth);
      } catch (error) {
        console.error("Error al cerrar sesión", error);
      }
    }
    setScreen('home'); 
  };

  
  // --- STATE: STUDY MODE ---
  const [activeLevel, setActiveLevel] = useState<StudyLevel | null>(null);
  const [currentChordIndex, setCurrentChordIndex] = useState<number>(0);
  const [studyCategory, setStudyCategory] = useState<StudyCategory>('major');

  // --- SCROLL RESTORATION EFFECT ---
  useEffect(() => {
    // When entering the study map, scroll to the last active level if it exists
    if (screen === 'study-map' && activeLevel) {
      // Use setTimeout to allow render to complete
      setTimeout(() => {
        const element = document.getElementById(`level-card-${activeLevel.id}`);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 100);
    }
  }, [screen]); // Depend on screen change

  // --- STATE: ARCADE MODE ---
  const [arcade, setArcade] = useState<ArcadeState>({
    score: 0,
    streak: 0,
    timeLeft: 60,
    mode: 'FIND_NOTE',
    targetNoteNames: [],
    targetLabel: '',
    selectedNotes: [],
    level: 1,
    isPlaying: false,
    feedbackMsg: '¡Listo!'
  });

  // --- STATE: SCORE ANIMATION ---
  const [isScoreAnimating, setIsScoreAnimating] = useState(false);

  // --- EFFECT: SCORE ANIMATION TRIGGER ---
  useEffect(() => {
    // Only animate if score is positive (prevents animation on reset to 0)
    if (arcade.score > 0) {
      setIsScoreAnimating(true);
      const timer = setTimeout(() => setIsScoreAnimating(false), 200); // 200ms pop effect
      return () => clearTimeout(timer);
    }
  }, [arcade.score]);

// --- EFFECT: SAVE HIGH SCORE TO DB ---
  useEffect(() => {
    if (screen === 'arcade' && !arcade.isPlaying && arcade.timeLeft === 0) {
      if (arcade.score > highScore) {
        setHighScore(arcade.score);
        
        if (user) {
          // SI ES USUARIO: Guardar en la Nube
          const saveToCloud = async () => {
            try {
              const userRef = doc(db, "users", user.uid);
              await setDoc(userRef, {
                highScore: arcade.score,
                displayName: user.displayName,
                lastPlayed: new Date().toISOString()
              }, { merge: true });
            } catch (e) {
              console.error("Error guardando:", e);
            }
          };
          saveToCloud();
        } else {
          // SI ES INVITADO: Guardar en LocalStorage
          localStorage.setItem('fretflow_highscore_guest', arcade.score.toString());
        }
      }
    }
  }, [screen, arcade.isPlaying, arcade.timeLeft, arcade.score, highScore, user]);

  // --- STATE: IMPROV MODE ---
  const [improv, setImprov] = useState<ImprovState>({
    step: 'MENU',
    isPlaying: false,
    currentChord: 'D',
    tempo: 160,
    selectedProgressionId: undefined,
    selectedKey: undefined
  });

  // --- AUDIO ENGINE ---
  const bandolaSynth = useRef<Tone.PolySynth | null>(null);
  const backingSynths = useRef<{cuatro: Tone.PolySynth, maracas: Tone.NoiseSynth} | null>(null);
  const backingPart = useRef<Tone.Part | null>(null);

  useEffect(() => {
    // 1. Bandola Synth (Natural Woody Sound)
    const reverb = new Tone.Reverb({ decay: 1.5, wet: 0.25 }).toDestination();
    
    bandolaSynth.current = new Tone.PolySynth(Tone.AMSynth, {
      harmonicity: 3, 
      detune: 0,
      oscillator: { type: "sine" }, 
      envelope: { 
        attack: 0.005, 
        decay: 0.15, 
        sustain: 0, 
        release: 1 
      },
      modulation: { type: "square" }, 
      modulationEnvelope: { 
        attack: 0.005, 
        decay: 0, 
        sustain: 1, 
        release: 0.5 
      }
    }).connect(reverb);
    bandolaSynth.current.volume.value = -4;

    // 2. Backing Track Synths
    const cuatro = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.01, decay: 0.1, sustain: 0, release: 0.1 },
      volume: -8
    }).toDestination();

    const maracas = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0 },
      volume: -12
    }).toDestination();

    backingSynths.current = { cuatro, maracas };

    return () => {
      bandolaSynth.current?.dispose();
      backingSynths.current?.cuatro.dispose();
      backingSynths.current?.maracas.dispose();
      backingPart.current?.dispose();
    };
  }, []);

  // --- AUDIO FUNCTIONS ---
  const playNote = (pos: NotePosition) => {
    if (!bandolaSynth.current) return;
    const baseNote = BANDOLA_TUNING_NOTES[pos.string as keyof typeof BANDOLA_TUNING_NOTES];
    const freq = Tone.Frequency(baseNote).transpose(pos.fret).toFrequency();
    bandolaSynth.current.triggerAttackRelease(freq, "8n");
  };

  const playChord = async (chord: ChordDefinition) => {
    if (!bandolaSynth.current) return;
    await Tone.start();
    
    // Parse our 'd-c-b-a' codes to real positions
    const positions = chord.codes.map(code => parseBandolaCode(code));
    
    // Convert to frequencies
    const notesToPlay = positions.map(pos => {
       const baseNote = BANDOLA_TUNING_NOTES[pos.string as keyof typeof BANDOLA_TUNING_NOTES];
       return Tone.Frequency(baseNote).transpose(pos.fret).toNote();
    });

    // Strum effect (staggered release)
    const now = Tone.now();
    notesToPlay.forEach((note, i) => {
      bandolaSynth.current?.triggerAttackRelease(note, "2n", now + (i * 0.05));
    });
  };

  const startBackingTrack = async () => {
    if (!improv.selectedKey || !improv.selectedProgressionId) return;

    await Tone.start();
    Tone.Transport.stop();
    Tone.Transport.cancel();
    
    // Set 3/4 Time
    Tone.Transport.timeSignature = 3; 
    Tone.Transport.bpm.value = improv.tempo;

    // Resolve Progression Template
    const progDef = JAM_PROGRESSIONS.find(p => p.id === improv.selectedProgressionId);
    if (!progDef) return;

    // Resolve Chords for the Loop (V7, I, etc. -> A7, D)
    // Structure is 4 measures.
    // Timepoints: 0:0, 1:0, 2:0, 3:0
    const events = progDef.steps.map((degree, index) => {
      return [
        // Beat 1 (Duration 2n covers beats 1 and 2)
        { time: `${index}:0`, chordDegree: degree, duration: '2n' }, 
        // Beat 3 (Accent on beat 3)
        { time: `${index}:2`, chordDegree: degree, duration: '4n' }
      ];
    }).flat();

    backingPart.current = new Tone.Part((time, value) => {
      if (backingSynths.current && improv.selectedKey) {
        
        const realChordName = getChordFromKey(improv.selectedKey, value.chordDegree);
        const rootNote = `${realChordName.replace('m','').replace('7','')}3`; // Simple octave assignment
        
        const third = Tone.Frequency(rootNote).transpose(value.chordDegree.includes('m') ? 3 : 4).toNote();
        const fifth = Tone.Frequency(rootNote).transpose(7).toNote();
        
        // Simple voicing
        const voicing = [rootNote, third, fifth];
        if (value.chordDegree.includes('7')) {
             voicing.push(Tone.Frequency(rootNote).transpose(10).toNote());
        }

        backingSynths.current.cuatro.triggerAttackRelease(voicing, "8n", time);
        
        Tone.Draw.schedule(() => {
          setImprov(prev => ({ ...prev, currentChord: realChordName }));
          highlightImprovBoard(realChordName);
        }, time);
      }
    }, events).start(0);

    const maracaLoop = new Tone.Loop((time) => {
       backingSynths.current?.maracas.triggerAttackRelease("16n", time);
    }, "8n").start(0);

    backingPart.current.loop = true;
    backingPart.current.loopEnd = "4m";
    Tone.Transport.start();
    setImprov(prev => ({ ...prev, isPlaying: true }));
  };

  const stopBackingTrack = () => {
    Tone.Transport.stop();
    setImprov(prev => ({ ...prev, isPlaying: false, currentChord: prev.selectedKey || 'D' }));
    if (improv.selectedKey) highlightImprovBoard(improv.selectedKey); 
  };

  const handleImprovBack = () => {
    // If playing or just selecting key, go back to Menu (Progression Select)
    if (improv.step === 'PLAYING' || improv.step === 'KEY_SELECT') {
      Tone.Transport.stop();
      setImprov(prev => ({ 
        ...prev, 
        step: 'MENU', 
        isPlaying: false, 
        selectedKey: undefined,
        selectedProgressionId: undefined
      }));
      setNoteStates(new Map());
    } else {
      // If in Menu, go Home
      setScreen('home');
    }
  };

  const highlightImprovBoard = (chordName: string) => {
    const newMap = new Map<string, NoteStatus>();
    
    // Scale highlight (safe notes) - Simplified to just Root Pentatonic or Chord Tones for now
    // Ideally, calculate scale based on key. For performance, we stick to chord tones highlighting.
    
    // Highlight Current Chord Tones
    const chordNotes = generateChordTones(chordName);
    chordNotes.forEach(pos => {
      newMap.set(`${pos.string}-${pos.fret}`, 'chord-tone');
    });
    
    setNoteStates(newMap);
  };

  // --- STUDY LOGIC ---
  const handleSelectLevel = (level: StudyLevel) => {
    setActiveLevel(level);
    setCurrentChordIndex(0);
    setScreen('study-game');
    loadStudyChord(level.chords[0]);
  };

  const loadStudyChord = (chord: ChordDefinition) => {
    const newMap = new Map<string, NoteStatus>();
    chord.codes.forEach(code => {
      const pos = parseBandolaCode(code);
      newMap.set(`${pos.string}-${pos.fret}`, 'chord-tone');
    });
    setNoteStates(newMap);
    playChord(chord);
  };

  const nextStudyChord = () => {
    if (!activeLevel) return;
    const nextIdx = currentChordIndex + 1;
    if (nextIdx < activeLevel.chords.length) {
      setCurrentChordIndex(nextIdx);
      loadStudyChord(activeLevel.chords[nextIdx]);
    }
  };

  const prevStudyChord = () => {
    if (!activeLevel) return;
    const prevIdx = currentChordIndex - 1;
    if (prevIdx >= 0) {
      setCurrentChordIndex(prevIdx);
      loadStudyChord(activeLevel.chords[prevIdx]);
    }
  };

  // --- GAME LOGIC: ARCADE MODE ---
  const startArcadeGame = async () => {
    await Tone.start();
    setScreen('arcade');
    setArcade({
      score: 0,
      streak: 0,
      timeLeft: 90, 
      mode: 'FIND_NOTE',
      targetNoteNames: [],
      targetLabel: '',
      selectedNotes: [],
      level: 1,
      isPlaying: true,
      feedbackMsg: '¡COMIENZA!'
    });
    generateNextArcadeTarget();
  };

  const generateNextArcadeTarget = () => {
    const r = Math.random();
    let mode: GameMode = 'FIND_NOTE';
    if (r > 0.4) mode = 'FIND_INTERVAL';
    if (r > 0.7) mode = 'BUILD_TRIAD';

    setNoteStates(new Map()); 

    if (mode === 'FIND_NOTE') {
      const s = Math.floor(Math.random() * 4) + 1;
      const f = Math.floor(Math.random() * 13);
      const targetName = NOTE_NAMES_BY_STRING[s][f];
      
      setArcade(prev => ({
        ...prev,
        mode: 'FIND_NOTE',
        targetNoteNames: [targetName],
        targetLabel: targetName,
        selectedNotes: [],
        feedbackMsg: `Nota: ${targetName}`,
        rootNotePos: undefined
      }));

    } else if (mode === 'FIND_INTERVAL') {
      const interval = INTERVALS[Math.floor(Math.random() * INTERVALS.length)];
      const s = Math.floor(Math.random() * 4) + 1;
      const f = Math.floor(Math.random() * 8); 
      const rootPos = { string: s, fret: f };
      const rootName = NOTE_NAMES_BY_STRING[s][f];
      
      const chromatic = ['A','A#','B','C','C#','D','D#','E','F','F#','G','G#'];
      const rootIndex = chromatic.indexOf(rootName);
      const targetIndex = (rootIndex + interval.semitones) % 12;
      const targetName = chromatic[targetIndex];

      setNoteStates(new Map([[`${s}-${f}`, 'root']]));

      setArcade(prev => ({
        ...prev,
        mode: 'FIND_INTERVAL',
        targetNoteNames: [targetName],
        targetLabel: interval.name,
        rootNotePos: rootPos,
        selectedNotes: [],
        feedbackMsg: `Busca: ${interval.name}`,
      }));

    } else if (mode === 'BUILD_TRIAD') {
      const triad = DIATONIC_TRIADS_D_MAJOR[Math.floor(Math.random() * DIATONIC_TRIADS_D_MAJOR.length)];
      
      setArcade(prev => ({
        ...prev,
        mode: 'BUILD_TRIAD',
        targetNoteNames: triad.notes,
        targetLabel: `Triada ${triad.root} ${triad.quality.split(' ')[0]}`,
        selectedNotes: [],
        feedbackMsg: `Arma: ${triad.root} ${triad.quality}`,
        rootNotePos: undefined
      }));
    }
  };

  const handleArcadeInput = (pos: NotePosition) => {
    if (!arcade.isPlaying) return;
    playNote(pos);

    const clickedNoteName = NOTE_NAMES_BY_STRING[pos.string][pos.fret];
    const mapKey = `${pos.string}-${pos.fret}`;
    
    if (arcade.mode === 'FIND_NOTE' || arcade.mode === 'FIND_INTERVAL') {
      if (clickedNoteName === arcade.targetNoteNames[0]) {
        const points = arcade.mode === 'FIND_INTERVAL' ? 15 : 10;
        triggerWin(points, mapKey);
      } else {
        triggerLoss(mapKey);
      }
    } else if (arcade.mode === 'BUILD_TRIAD') {
      if (arcade.targetNoteNames.includes(clickedNoteName)) {
        if (!arcade.selectedNotes.includes(clickedNoteName)) {
           const newSelected = [...arcade.selectedNotes, clickedNoteName];
           setNoteStates(prev => new Map(prev).set(mapKey, 'chord-tone'));
           
           if (newSelected.length === 3) {
             setArcade(prev => ({ ...prev, selectedNotes: newSelected }));
             setTimeout(() => triggerWin(25, mapKey), 200);
           } else {
             setArcade(prev => ({ 
               ...prev, 
               selectedNotes: newSelected,
               feedbackMsg: `${newSelected.length}/3 Notas` 
             }));
           }
        }
      } else {
        triggerLoss(mapKey);
      }
    }
  };

  const triggerWin = (points: number, hitKey: string) => {
    const newStreak = arcade.streak + 1;
    const multiplier = Math.min(newStreak, 5);
    const finalPoints = points * multiplier;

    setArcade(prev => ({
      ...prev,
      score: prev.score + finalPoints,
      streak: newStreak,
      feedbackMsg: `¡BIEN! +${finalPoints}`
    }));

    if (arcade.mode !== 'BUILD_TRIAD') {
       setNoteStates(prev => new Map(prev).set(hitKey, 'hit'));
    } 
    
    setTimeout(generateNextArcadeTarget, 600);
  };

  const triggerLoss = (missKey: string) => {
    setArcade(prev => ({
      ...prev,
      streak: 0,
      selectedNotes: [], 
      feedbackMsg: '¡FALLO!'
    }));
    
    if (arcade.mode === 'BUILD_TRIAD') {
      setNoteStates(new Map([[missKey, 'miss']]));
    } else {
      setNoteStates(prev => new Map(prev).set(missKey, 'miss'));
    }

    // Reset feedback after 1s so user can see instructions again
    setTimeout(() => {
      setArcade(prev => {
        if (prev.feedbackMsg === '¡FALLO!') {
          return { ...prev, feedbackMsg: '' };
        }
        return prev;
      });
      // Also clear the miss marker on the board to clean up the visual field
      setNoteStates(prev => {
        const newMap = new Map(prev);
        // Only delete if it's still marked as miss (player hasn't hit a new correct note on top of it)
        if (newMap.get(missKey) === 'miss') {
          newMap.delete(missKey);
        }
        return newMap;
      });
    }, 1000);
  };

  useEffect(() => {
    if (screen === 'arcade' && arcade.isPlaying) {
      const timer = setInterval(() => {
        setArcade(prev => {
          if (prev.timeLeft <= 1) {
            clearInterval(timer);
            return { ...prev, timeLeft: 0, isPlaying: false, feedbackMsg: '¡TIEMPO!' };
          }
          return { ...prev, timeLeft: prev.timeLeft - 1 };
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [screen, arcade.isPlaying]);

  // --- JAM SESSION FLOW ---
  const initImprov = () => {
    setImprov({
      step: 'MENU',
      isPlaying: false,
      currentChord: '',
      tempo: 160,
      selectedProgressionId: undefined,
      selectedKey: undefined
    });
    setScreen('improv');
  };

  const handleProgressionSelect = (id: ProgressionId) => {
    setImprov(prev => ({ ...prev, selectedProgressionId: id, step: 'KEY_SELECT' }));
  };

  const handleKeySelect = (keyRoot: string) => {
    setImprov(prev => ({ ...prev, selectedKey: keyRoot, step: 'PLAYING', currentChord: keyRoot }));
    // Automatically start after a slight delay for transition
    setTimeout(startBackingTrack, 100);
  };

  // --- AUTH/LOGIN RENDER LOGIC ---
  if (isAuthChecking) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-background-dark text-white">
        <div className="animate-pulse text-primary font-bold tracking-widest">CARGANDO...</div>
      </div>
    );
  }

  // --- MAIN RENDER ---
  return (
    <div className="flex flex-col h-screen bg-background-dark text-white font-display overflow-hidden relative">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_10%,_var(--tw-gradient-stops))] from-surface-dark via-background-dark to-black pointer-events-none" />
      
      {/* --- MENU SCREEN --- */}
      {screen === 'home' && (
        <div className="flex-1 flex flex-col items-center justify-center p-8 z-10 animate-in zoom-in duration-500 overflow-y-auto relative">
          
          {/* USER PROFILE SECTION (Top Right) */}
          <div className="absolute top-6 right-6 z-20">
            {user ? (
               <div className="flex items-center gap-3 bg-[#1e2b1a] border border-white/10 rounded-full p-2 pr-6 shadow-lg animate-in fade-in slide-in-from-top-4">
                 <img 
                   src={user.photoURL || `https://ui-avatars.com/api/?name=${user.displayName || 'U'}&background=46ec13&color=000`} 
                   alt="Profile" 
                   className="w-10 h-10 rounded-full border border-primary/50"
                 />
                 <div className="text-left">
                   <p className="text-[10px] text-primary font-bold uppercase tracking-widest leading-none mb-1">
                     Bienvenido
                   </p>
                   <p className="text-sm font-bold text-white leading-none">{user.displayName?.split(' ')[0] || 'Musico'}</p>
                 </div>
                 <button onClick={handleLogout} className="ml-2 text-white/40 hover:text-red-400 transition-colors" title="Cerrar Sesión">
                   <span className="material-symbols-outlined">logout</span>
                 </button>
               </div>
            ) : (
               <button 
                 onClick={handleLogin}
                 className="group flex items-center gap-3 bg-white text-black px-5 py-2.5 rounded-full font-bold text-sm hover:bg-gray-100 transition-all shadow-lg animate-in fade-in slide-in-from-top-4 active:scale-95"
               >
                 <div className="w-5 h-5 relative flex items-center justify-center">
                    <svg viewBox="0 0 24 24" className="w-full h-full">
                         <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                         <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                         <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                         <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                    </svg>
                 </div>
                 <span>Acceder con Google</span>
               </button>
            )}
          </div>

          <h1 className="text-6xl font-black italic tracking-tighter mb-2 text-center">FRET<span className="text-primary text-shadow-glow">FLOW</span></h1>
          <p className="text-sm uppercase tracking-[0.4em] text-primary/60 mb-12">Bandola Llanera</p>
          
          <div className="grid gap-6 w-full max-w-md">
            
            {/* Study Mode Button */}
            <button 
              onClick={() => setScreen('study-map')}
              className="group relative h-20 bg-[#1e2b1a] border border-yellow-500/20 rounded-3xl overflow-hidden hover:border-yellow-500 transition-all active:scale-95"
            >
              <div className="absolute inset-0 bg-yellow-500/10 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
              <div className="relative flex items-center justify-between px-8 h-full">
                <div className="text-left">
                  <h2 className="text-xl font-black text-white group-hover:text-yellow-400 transition-colors">ESTUDIA ACORDES</h2>
                  <p className="text-xs text-gray-400">Historia por Niveles</p>
                </div>
                <span className="material-symbols-outlined text-3xl text-yellow-500">menu_book</span>
              </div>
            </button>

            <button 
              onClick={startArcadeGame}
              className="group relative h-20 bg-[#1e2b1a] border border-primary/20 rounded-3xl overflow-hidden hover:border-primary transition-all active:scale-95"
            >
              <div className="absolute inset-0 bg-primary/10 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
              <div className="relative flex items-center justify-between px-8 h-full">
                <div className="text-left">
                  <h2 className="text-xl font-black text-white group-hover:text-primary transition-colors">ARCADE</h2>
                  <div className="flex flex-col items-start">
                     <p className="text-xs text-gray-400">Entrenamiento Auditivo</p>
                     <p className="text-[10px] text-primary uppercase tracking-widest mt-1">Récord: {highScore}</p>
                  </div>
                </div>
                <span className="material-symbols-outlined text-3xl text-primary animate-pulse">speed</span>
              </div>
            </button>
<button
            onClick={() => setShowLeaderboard(true)}
            className="mt-4 flex items-center gap-2 px-6 py-3 bg-yellow-600/20 hover:bg-yellow-600/30 text-yellow-500 border border-yellow-500/50 rounded-lg transition-all mx-auto w-full justify-center"
          >
            <span className="material-symbols-outlined">trophy</span>
            Ver Ranking Top 10
          </button>

            <button 
              onClick={initImprov}
              className="group relative h-20 bg-[#1e2b1a] border border-primary/20 rounded-3xl overflow-hidden hover:border-primary transition-all active:scale-95"
            >
              <div className="absolute inset-0 bg-blue-500/10 translate-y-full group-hover:translate-y-0 transition-transform duration-300" />
              <div className="relative flex items-center justify-between px-8 h-full">
                <div className="text-left">
                  <h2 className="text-xl font-black text-white group-hover:text-blue-400 transition-colors">JAM SESSION</h2>
                  <p className="text-xs text-gray-400">Práctica de Joropo (3/4)</p>
                </div>
                <span className="material-symbols-outlined text-3xl text-blue-400">queue_music</span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* --- STUDY MAP --- */}
      {screen === 'study-map' && (
        <>
          <header className="h-24 shrink-0 flex items-center justify-between px-6 bg-black/40 backdrop-blur-md border-b border-white/5 z-20">
             <button onClick={() => setScreen('home')} className="size-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center">
               <span className="material-symbols-outlined">arrow_back</span>
             </button>
             <h2 className="text-lg font-black text-white">MAPA DE APRENDIZAJE</h2>
             <div className="size-12" />
          </header>

          <div className="flex justify-center gap-3 p-4 sticky top-0 z-10 bg-black/60 backdrop-blur-md border-b border-white/5">
            <button 
              onClick={() => setStudyCategory('major')}
              className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
                studyCategory === 'major' 
                ? 'bg-primary text-black shadow-glow' 
                : 'bg-white/10 text-white/60 hover:bg-white/20'
              }`}
            >
              MAYOR
            </button>
            <button 
              onClick={() => setStudyCategory('minor')}
              className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
                studyCategory === 'minor' 
                ? 'bg-purple-500 text-black shadow-[0_0_15px_rgba(168,85,247,0.5)]' 
                : 'bg-white/10 text-white/60 hover:bg-white/20'
              }`}
            >
              MENOR
            </button>
            <button 
              onClick={() => setStudyCategory('diminished')}
              className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
                studyCategory === 'diminished' 
                ? 'bg-rose-500 text-black shadow-[0_0_15px_rgba(244,63,94,0.5)]' 
                : 'bg-white/10 text-white/60 hover:bg-white/20'
              }`}
            >
              DISMINUIDO
            </button>
          </div>
          
          <main className="flex-1 overflow-y-auto relative p-8">
            <div className="max-w-md mx-auto relative space-y-12 pb-24">
               {/* Pedagogical Introduction Card */}
               <div className="relative group animate-in fade-in slide-in-from-bottom-4 duration-500">
                    <div className="absolute left-1/2 -translate-x-1/2 -top-6 w-4 h-4 bg-background-dark border-2 border-white/20 rounded-full z-10" />
                    <div className="w-full text-left relative overflow-hidden rounded-3xl border-2 border-primary/20 bg-black/40 p-6">
                        <div className="flex items-center gap-3 mb-4">
                            <span className="material-symbols-outlined text-3xl text-primary">music_note</span>
                            <div>
                                <h3 className="text-xl font-black text-white">LA LÓGICA DE LA BANDOLA</h3>
                                <p className="text-xs text-primary font-bold tracking-widest uppercase">AFINACIÓN A-D-A-E</p>
                            </div>
                        </div>
                        <div className="space-y-4 text-sm text-gray-300 leading-relaxed">
                            <p>
                                A diferencia de la guitarra (afinada por cuartas), la Bandola Llanera utiliza una afinación mixta única:
                                <span className="text-white font-bold"> A2 - D3 - A3 - E4</span>.
                            </p>
                            <ul className="list-disc pl-4 space-y-1 text-white/80">
                                <li><strong className="text-primary">4ta (Bordón):</strong> La (A)</li>
                                <li><strong className="text-primary">3ra:</strong> Re (D) <span className="text-[10px] opacity-50">(4ta Justa)</span></li>
                                <li><strong className="text-primary">2da:</strong> La (A) <span className="text-[10px] opacity-50">(5ta Justa)</span></li>
                                <li><strong className="text-primary">1ra (Prima):</strong> Mi (E) <span className="text-[10px] opacity-50">(5ta Justa)</span></li>
                            </ul>
                            <p>
                                Esta simetría de quintas entre las cuerdas agudas permite que las formas de los acordes se muevan geométricamente por el diapasón.
                                Aquí aprenderás a conectar estas "Formas" (similar al sistema CAGED) para dominar todo el instrumento.
                            </p>
                        </div>
                    </div>
               </div>

               {STUDY_CURRICULUM
                 .filter(level => level.category === studyCategory)
                 .map((level, idx) => (
                 <div key={level.id} id={`level-card-${level.id}`} className="relative group animate-in fade-in slide-in-from-bottom-4 duration-500 fill-mode-both" style={{ animationDelay: `${idx * 100}ms` }}>
                    <div className="absolute left-1/2 -translate-x-1/2 -top-6 w-4 h-4 bg-background-dark border-2 border-white/20 rounded-full z-10" />
                    
                    <button 
                      onClick={() => handleSelectLevel(level)}
                      className={`
                        w-full text-left relative overflow-hidden rounded-3xl border-2 transition-all hover:scale-[1.02]
                        ${level.color === 'text-primary' ? 'border-primary/30 hover:border-primary bg-primary/5' : level.color.includes('blue') ? 'border-blue-400/30 hover:border-blue-400 bg-blue-400/5' : level.color.includes('purple') ? 'border-purple-400/30 hover:border-purple-400 bg-purple-400/5' : level.color.includes('rose') ? 'border-rose-400/30 hover:border-rose-400 bg-rose-400/5' : 'border-yellow-500/30 hover:border-yellow-500 bg-yellow-500/5'}
                      `}
                    >
                      <div className="p-6">
                        <div className="flex items-center justify-between mb-2">
                          <span className={`text-xs font-black tracking-widest uppercase ${level.color}`}>{level.title}</span>
                          <span className="material-symbols-outlined text-white/50 group-hover:text-white">play_circle</span>
                        </div>
                        <h3 className="text-2xl font-black text-white mb-2">{level.subtitle}</h3>
                        <p className="text-sm text-gray-400 leading-relaxed">{level.description}</p>
                      </div>
                    </button>
                 </div>
               ))}
               
               {STUDY_CURRICULUM.filter(level => level.category === studyCategory).length === 0 && (
                 <div className="text-center text-white/40 italic py-12">
                   No hay niveles disponibles en esta categoría.
                 </div>
               )}
            </div>
          </main>
        </>
      )}

      {/* --- STUDY GAME --- */}
      {screen === 'study-game' && activeLevel && (
        // (Existing Study Game Render)
        <>
          <header className="h-24 shrink-0 flex items-center justify-between px-6 bg-black/40 backdrop-blur-md border-b border-white/5 z-20">
             <button onClick={() => setScreen('study-map')} className="size-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center">
               <span className="material-symbols-outlined">map</span>
             </button>
             
             <div className="flex flex-col items-center">
                <span className={`text-[10px] font-black tracking-widest uppercase ${activeLevel.color}`}>
                  {activeLevel.title} • {currentChordIndex + 1}/{activeLevel.chords.length}
                </span>
                <span className="text-white font-bold text-lg">{activeLevel.chords[currentChordIndex].name}</span>
             </div>

             <div className="size-12" />
          </header>

          <main className="flex-1 flex flex-col overflow-hidden relative">
             <div className="flex-1 overflow-y-auto pb-24 pt-4 flex flex-col items-center justify-start">
               <Fretboard 
                 noteStates={noteStates}
                 onNoteClick={(pos) => playNote(pos)}
                 isInteractive={true}
                 fretRange={[0, 15]}
                 useFlats={
                    activeLevel.useFlats !== undefined ? activeLevel.useFlats : (
                      activeLevel.color.includes('blue') || 
                      activeLevel.chords[currentChordIndex].name.includes('Bemol') ||
                      activeLevel.chords[currentChordIndex].name.includes('Fa Mayor')
                    )
                 }
               />
             </div>

             <div className="absolute bottom-8 left-0 right-0 flex justify-center gap-4 px-6 z-30">
                <button 
                  onClick={prevStudyChord}
                  disabled={currentChordIndex === 0}
                  className="size-14 rounded-full bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center backdrop-blur-md border border-white/10 hover:bg-white/20 transition-all"
                >
                  <span className="material-symbols-outlined">arrow_back</span>
                </button>

                <button 
                  onClick={() => playChord(activeLevel.chords[currentChordIndex])}
                  className={`h-14 px-8 rounded-full font-black text-black flex items-center gap-2 shadow-lg hover:scale-105 transition-transform ${activeLevel.color.replace('text-', 'bg-')}`}
                >
                  <span className="material-symbols-outlined">volume_up</span>
                  ESCUCHAR
                </button>

                <button 
                  onClick={nextStudyChord}
                  disabled={currentChordIndex === activeLevel.chords.length - 1}
                  className="size-14 rounded-full bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center backdrop-blur-md border border-white/10 hover:bg-white/20 transition-all"
                >
                  <span className="material-symbols-outlined">arrow_forward</span>
                </button>
             </div>
          </main>
        </>
      )}

      {/* --- ARCADE SCREEN --- */}
      {screen === 'arcade' && (
        // (Existing Arcade Render)
        <>
          <header className="h-28 shrink-0 flex items-center justify-between px-6 bg-black/40 backdrop-blur-md border-b border-white/5 z-20">
            <div className={`text-center w-20 ${arcade.timeLeft < 10 ? 'text-red-500 animate-pulse' : 'text-white'}`}>
               <span className="block text-2xl font-black tabular-nums">{arcade.timeLeft}s</span>
               <span className="text-[9px] uppercase tracking-widest text-white/50">TIEMPO</span>
            </div>

            <div className="flex-1 text-center px-2">
               {/* Score Display with Animation */}
               <span className={`block text-4xl font-black text-primary drop-shadow-[0_0_10px_rgba(70,236,19,0.5)] tabular-nums transition-all duration-200 ease-out ${isScoreAnimating ? 'scale-125 text-white brightness-150' : ''}`}>
                 {arcade.score}
               </span>
               <div className="flex flex-col items-center">
                  <span className="text-[9px] uppercase tracking-widest text-white/50 mb-1">
                    {arcade.mode === 'FIND_NOTE' && 'ENCUENTRA LA NOTA'}
                    {arcade.mode === 'FIND_INTERVAL' && 'CALCULA EL INTERVALO'}
                    {arcade.mode === 'BUILD_TRIAD' && 'ARMA LA TRIADA (En D)'}
                  </span>
                  <span className={`text-sm md:text-lg text-white font-bold animate-pulse-fast whitespace-nowrap ${arcade.mode === 'BUILD_TRIAD' ? 'text-yellow-400' : ''}`}>
                     {arcade.feedbackMsg.includes('FALLO') || arcade.feedbackMsg.includes('BIEN') 
                        ? arcade.feedbackMsg 
                        : arcade.targetLabel
                     }
                  </span>
               </div>
            </div>

            <div className="w-20 flex justify-end">
              <button 
                onClick={() => setScreen('home')} 
                className="size-12 rounded-full bg-white/10 hover:bg-red-500/20 hover:text-red-500 flex items-center justify-center transition-colors active:scale-90"
              >
                <span className="material-symbols-outlined text-2xl">close</span>
              </button>
            </div>
          </header>

          <main className="flex-1 overflow-y-auto overflow-x-hidden relative scroll-smooth">
             {arcade.streak > 1 && (
               <div className="absolute top-10 left-1/2 -translate-x-1/2 font-black text-8xl text-white/5 rotate-90 select-none pointer-events-none z-0">
                 {arcade.streak}x
               </div>
             )}
             
             <div className="pt-4 pb-12">
               <Fretboard 
                 noteStates={noteStates}
                 onNoteClick={handleArcadeInput}
                 isInteractive={arcade.isPlaying}
               />
             </div>

             {!arcade.isPlaying && arcade.timeLeft === 0 && (
               <div className="fixed inset-0 bg-black/90 flex items-center justify-center backdrop-blur-md z-50 animate-in fade-in duration-300">
                 <div className="text-center p-10 bg-[#1e2b1a] border border-primary/50 rounded-[3rem] shadow-glow transform scale-110">
                   <h2 className="text-5xl font-black mb-4 text-white">¡TIEMPO!</h2>
                   <div className="mb-4">
                     <p className="text-sm text-gray-400 uppercase tracking-widest mb-2">Puntuación Final</p>
                     <p className="text-6xl font-black text-primary">{arcade.score}</p>
                   </div>
                   
                   <div className="mb-8">
                      {arcade.score >= highScore && arcade.score > 0 ? (
                        <p className="text-yellow-400 font-black animate-pulse text-lg">¡NUEVO RÉCORD! 🏆</p>
                      ) : (
                        <p className="text-sm text-gray-500">Récord Personal: {highScore}</p>
                      )}
                   </div>

                   <button onClick={() => setScreen('home')} className="w-full py-4 bg-primary text-black font-black rounded-2xl hover:scale-105 transition-transform text-lg shadow-lg">
                     CONTINUAR
                   </button>
                 </div>
               </div>
             )}
          </main>
        </>
      )}

      {/* --- IMPROV SCREEN --- */}
      {screen === 'improv' && (
        <>
          <header className="h-24 shrink-0 flex items-center justify-between px-6 bg-black/40 backdrop-blur-md border-b border-white/5 z-20">
             <button onClick={handleImprovBack} className="size-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center">
               <span className="material-symbols-outlined">arrow_back</span>
             </button>
             
             <div className="flex flex-col items-center">
               <h2 className="text-xs font-bold tracking-widest text-primary uppercase mb-1">Improvisación</h2>
               <div className="flex items-center gap-2">
                 <span className={`w-2 h-2 rounded-full ${improv.isPlaying ? 'bg-primary animate-pulse' : 'bg-white/20'}`}></span>
                 <p className="text-sm text-white font-bold">
                   {improv.step === 'PLAYING' 
                     ? (
                       // Dynamic Header Logic for Key and Mode (m)
                       (() => {
                         const prog = JAM_PROGRESSIONS.find(p => p.id === improv.selectedProgressionId);
                         const isMinor = prog?.category === 'Menor';
                         const keyRoot = improv.selectedKey;
                         const keyLabel = isMinor ? `${keyRoot}m` : keyRoot;
                         return `${keyLabel} - ${prog?.name}`;
                       })()
                     ) 
                     : 'Configuración'}
                 </p>
               </div>
             </div>

             {/* Only show Play/Stop if we are in Playing state */}
             {improv.step === 'PLAYING' ? (
                <button onClick={improv.isPlaying ? stopBackingTrack : startBackingTrack} className={`size-12 rounded-full flex items-center justify-center ${improv.isPlaying ? 'bg-red-500/20 text-red-400' : 'bg-primary/20 text-primary'} transition-colors`}>
                  <span className="material-symbols-outlined text-2xl">{improv.isPlaying ? 'stop' : 'play_arrow'}</span>
                </button>
             ) : (
                <div className="size-12" />
             )}
          </header>

          <main className="flex-1 overflow-y-auto overflow-x-hidden relative flex flex-col">
             
             {/* STEP 1: PROGRESSION SELECT */}
             {improv.step === 'MENU' && (
               <div className="flex-1 p-8 flex flex-col items-center justify-center animate-in zoom-in duration-300">
                  <h3 className="text-2xl font-black text-white mb-8 text-center">ELIGE TU JOROPO</h3>
                  
                  <div className="w-full max-w-md space-y-8">
                     {/* Major */}
                     <div>
                       <h4 className="text-xs font-bold text-blue-400 uppercase tracking-widest mb-4 border-b border-blue-400/20 pb-2">Tonalidad Mayor</h4>
                       <div className="grid gap-4">
                          {JAM_PROGRESSIONS.filter(p => p.category === 'Mayor').map(p => (
                            <button 
                              key={p.id}
                              onClick={() => handleProgressionSelect(p.id)}
                              className="w-full p-6 bg-[#1e2b1a] border border-blue-400/20 rounded-2xl hover:border-blue-400 hover:bg-blue-400/10 transition-all text-left group"
                            >
                              <div className="flex justify-between items-center">
                                <span className="font-black text-xl text-white group-hover:text-blue-400">{p.name}</span>
                                <span className="text-xs text-white/40 font-mono bg-black/20 px-2 py-1 rounded">{p.steps.join(' - ')}</span>
                              </div>
                            </button>
                          ))}
                       </div>
                     </div>

                     {/* Minor */}
                     <div>
                       <h4 className="text-xs font-bold text-purple-400 uppercase tracking-widest mb-4 border-b border-purple-400/20 pb-2">Tonalidad Menor</h4>
                       <div className="grid gap-4">
                          {JAM_PROGRESSIONS.filter(p => p.category === 'Menor').map(p => (
                            <button 
                              key={p.id}
                              onClick={() => handleProgressionSelect(p.id)}
                              className="w-full p-6 bg-[#1e2b1a] border border-purple-400/20 rounded-2xl hover:border-purple-400 hover:bg-purple-400/10 transition-all text-left group"
                            >
                               <div className="flex justify-between items-center">
                                <span className="font-black text-xl text-white group-hover:text-purple-400">{p.name}</span>
                                <span className="text-xs text-white/40 font-mono bg-black/20 px-2 py-1 rounded">{p.steps.join(' - ')}</span>
                              </div>
                            </button>
                          ))}
                       </div>
                     </div>
                  </div>
               </div>
             )}

             {/* STEP 2: CIRCLE OF 4THS (KEY SELECT) */}
             {improv.step === 'KEY_SELECT' && (
               <div className="flex-1 flex flex-col items-center justify-center p-8 animate-in zoom-in duration-300">
                  <h3 className="text-2xl font-black text-white mb-8 text-center">ELIGE LA TONALIDAD</h3>
                  
                  {/* Tempo Slider */}
                  <div className="w-full max-w-xs mb-8 bg-[#1e2b1a] p-4 rounded-2xl border border-white/10">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm font-bold text-white uppercase tracking-wider">Tempo</span>
                      <span className="text-xl font-black text-primary tabular-nums">{improv.tempo} BPM</span>
                    </div>
                    <input 
                      type="range" 
                      min="60" 
                      max="220" 
                      step="5"
                      value={improv.tempo} 
                      onChange={(e) => setImprov(prev => ({ ...prev, tempo: parseInt(e.target.value) }))}
                      className="w-full h-2 bg-black/40 rounded-lg appearance-none cursor-pointer accent-primary"
                    />
                  </div>

                  <div className="relative w-80 h-80 rounded-full border border-white/5 bg-black/20 shadow-2xl">
                     {/* Center Decoration */}
                     <div className="absolute inset-0 m-auto w-24 h-24 rounded-full bg-background-dark border border-white/10 flex items-center justify-center">
                        <span className="material-symbols-outlined text-4xl text-white/20">music_note</span>
                     </div>

                     {CIRCLE_OF_KEYS.map((key, i) => {
                       // Position calculation (starting from top C, going counter-clockwise for circle of 4ths?)
                       // Actually standard Circle of 5ths goes clockwise (C G D A). Circle of 4ths goes (C F Bb Eb).
                       // Our array `CIRCLE_OF_KEYS` is ordered [C, F, Bb...]. 
                       // To render in a circle:
                       // -90 deg is Top (C). 
                       const angleDeg = (i * 30) - 90; 
                       const angleRad = angleDeg * (Math.PI / 180);
                       const radius = 130; // px
                       const x = Math.cos(angleRad) * radius;
                       const y = Math.sin(angleRad) * radius;

                       return (
                         <button
                           key={key.root}
                           onClick={() => handleKeySelect(key.root)}
                           style={{
                             transform: `translate(${x}px, ${y}px)`,
                             position: 'absolute',
                             top: '50%',
                             left: '50%',
                             marginTop: '-24px', // Half height
                             marginLeft: '-24px' // Half width
                           }}
                           className="size-12 rounded-full bg-[#2a3b25] border border-white/20 hover:bg-primary hover:text-black hover:scale-110 hover:border-primary transition-all shadow-lg flex items-center justify-center font-black text-xs md:text-sm text-white"
                         >
                           {/* Use label if available (for F#/Gb), otherwise root */}
                           {key.label || key.root}
                         </button>
                       );
                     })}
                  </div>
               </div>
             )}

             {/* STEP 3: PLAYING BOARD */}
             {improv.step === 'PLAYING' && (
                <div className="flex-1 flex flex-col">
                  <div className="sticky top-0 z-30 w-full bg-gradient-to-b from-black/80 to-transparent p-4 flex justify-center pointer-events-none">
                    <div className="text-7xl font-black text-white/20 uppercase">
                      {improv.currentChord}
                    </div>
                  </div>

                  <div className="pb-12">
                    <Fretboard 
                      noteStates={noteStates}
                      onNoteClick={(pos) => playNote(pos)}
                      isInteractive={true}
                      useFlats={
                        // Logic for board: 
                        // If it's a Flat key (F, Bb, Eb...) or explicitly F#/Gb context where F is flat-ish, show flats.
                        // However, F# is usually sharps.
                        ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'].includes(improv.selectedKey || '') || 
                        // Also check if the progression might force a flat chord (like F major in C minor)
                        (improv.selectedKey === 'C' && JAM_PROGRESSIONS.find(p => p.id === improv.selectedProgressionId)?.category === 'Menor') ||
                        // Specific F# check: if user picked F# (labeled F#/Gb), we usually stick to Sharps unless we want to support Gb toggle.
                        // Default to existing logic plus the flat keys.
                        improv.selectedKey?.includes('b')
                      }
                    />
                  </div>
                </div>
             )}
          </main>
        </>
      )}
{/* Ventana de Ranking */}
      {showLeaderboard && (
        <Leaderboard onClose={() => setShowLeaderboard(false)} />
      )}

    </div>
  );
};

export default App;
