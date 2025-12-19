
import React from 'react';
import { NotePosition, NoteStatus } from '../types';
import { NOTE_NAMES_BY_STRING, NOTE_NAMES_FLATS_BY_STRING } from '../constants';

interface FretboardProps {
  noteStates?: Map<string, NoteStatus>; // Key: "string-fret"
  onNoteClick?: (pos: NotePosition) => void;
  fretRange?: [number, number];
  isInteractive?: boolean;
  useFlats?: boolean;
}

const Fretboard: React.FC<FretboardProps> = ({
  noteStates = new Map(),
  onNoteClick,
  fretRange = [0, 12],
  isInteractive = true,
  useFlats = false
}) => {
  // Generate the range of frets (Rows)
  const frets = Array.from({ length: fretRange[1] - fretRange[0] + 1 }, (_, i) => i + fretRange[0]);
  
  // Strings Order (Columns): 4 (Low A) -> 1 (High E) [Thumb Bass Style for Mobile]
  const strings = [4, 3, 2, 1];

  const getStatus = (s: number, f: number): NoteStatus => {
    return noteStates.get(`${s}-${f}`) || 'default';
  };

  const getNoteName = (s: number, f: number) => {
    const map = useFlats ? NOTE_NAMES_FLATS_BY_STRING : NOTE_NAMES_BY_STRING;
    return map[s]?.[f] || '';
  };

  return (
    <div className="w-full flex justify-center pb-24 select-none">
      {/* Board Container */}
      <div className="relative flex flex-row gap-2 rounded-b-3xl w-full max-w-md transition-all duration-500">
        
        {/* --- LEFT: Fret Numbers --- */}
        <div className="flex flex-col pt-[4px] w-8 shrink-0 text-white/40 font-bold text-xs font-mono text-center">
           {frets.map(f => (
             <div key={`num-${f}`} className={`
               flex items-center justify-center
               ${f === 0 ? 'h-[50px] mb-1 text-yellow-500' : 'h-[70px]'}
             `}>
               {f === 0 ? '0' : f}
             </div>
           ))}
        </div>

        {/* --- RIGHT: The Fretboard Grid (Ebony) --- */}
        <div className="relative flex-1 rounded-b-2xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.8)] ebony-texture border-x-8 border-[#0a0908]">
          
          {/* Rupture Zone (Visual gap between String 4 and 3 - faint highlight) */}
          <div className="absolute top-0 bottom-0 left-[25%] w-full bg-gradient-to-r from-transparent via-white/5 to-transparent pointer-events-none z-0" />

          {/* Grid Layout */}
          <div className="grid w-full relative z-10"
               style={{
                 display: 'grid',
                 gridTemplateColumns: `repeat(4, 1fr)`,
                 // Nut is smaller (50px), others are large targets (70px)
                 gridTemplateRows: `50px repeat(${frets.length - 1}, 70px)`
               }}>

            {frets.map(f => (
              <React.Fragment key={`row-${f}`}>
                {strings.map(s => {
                  const status = getStatus(s, f);
                  const isNut = f === 0;

                  return (
                    <Cell 
                      key={`${s}-${f}`} 
                      s={s} f={f} 
                      status={status} 
                      isNut={isNut}
                      onClick={() => isInteractive && onNoteClick?.({ string: s, fret: f })}
                      noteName={getNoteName(s, f)}
                    />
                  );
                })}
              </React.Fragment>
            ))}

          </div>
        </div>
      </div>
    </div>
  );
};

// --- SUB-COMPONENT: Fret Cell ---
interface CellProps {
  s: number;
  f: number;
  status: NoteStatus;
  isNut: boolean;
  onClick: () => void;
  noteName: string;
}

const Cell: React.FC<CellProps> = ({ s, f, status, isNut, onClick, noteName }) => {
  // String Styling
  const stringWidth = s >= 3 ? (s === 4 ? 4 : 3) : (s === 2 ? 2 : 2);
  const isWound = s >= 3;
  
  // Use realistic texture classes
  const stringClass = isWound ? 'string-wound-gold' : 'string-nylon';

  // Visual Styling for Notes (Force Circles)
  let dotClass = "scale-0 opacity-0";
  
  if (status !== 'default') {
    dotClass = "scale-100 opacity-100";
    if (status === 'safe') {
      dotClass += " bg-white/20 w-4 h-4 rounded-full backdrop-blur-sm";
    } else if (status === 'chord-tone') {
      // Enhanced visual for Jam Session chord tones: Larger, brighter, with ring
      dotClass += " bg-primary w-14 h-14 rounded-full shadow-[0_0_30px_#46ec13] ring-4 ring-white/20 animate-pulse z-20";
    } else if (status === 'target') {
      dotClass += " border-4 border-primary w-12 h-12 rounded-full animate-bounce bg-transparent z-20";
    } else if (status === 'hit') {
      dotClass += " bg-primary w-12 h-12 rounded-full shadow-[0_0_30px_#46ec13] animate-pulse opacity-60 z-10";
    } else if (status === 'miss') {
      dotClass += " bg-red-500 w-10 h-10 rounded-full shadow-[0_0_20px_red] z-20";
    } else if (status === 'root') {
      // New status for Interval Game Mode (shows start point)
      dotClass += " bg-blue-500 w-10 h-10 rounded-full shadow-[0_0_20px_blue] z-20 animate-pulse";
    }
  }

  // Nut Styling: Use bone texture class on the cell itself
  const cellBg = isNut ? 'nut-bone z-20 relative' : 'relative';

  return (
    <div 
      className={`
        flex items-center justify-center cursor-pointer 
        ${cellBg}
        active:bg-white/5
      `}
      onClick={onClick}
    >
      {/* 1. NUT GROOVE (Specific visual for Fret 0) */}
      {isNut && (
        <div className="absolute top-0 bottom-0 w-2 bg-black/10 shadow-[inset_0_1px_3px_rgba(0,0,0,0.4)] z-0" 
             style={{ borderRadius: '2px' }}
        />
      )}

      {/* 2. Fret Wire (Realistic Silver) - Positioned at Bottom of cell */}
      {!isNut && (
         <div className="absolute bottom-0 left-0 w-full h-[4px] fret-silver z-10" />
      )}

      {/* 3. String Line (Realistic) - Centered precisely */}
      <div className={`absolute h-full pointer-events-none z-10 ${stringClass} shadow-md`}
           style={{ width: `${stringWidth}px` }}
      />

      {/* 4. Inlay Dots (Mother of Pearl style) */}
      {[3, 5, 7, 9].includes(f) && s === 3 && (
        <div className="absolute w-4 h-4 bg-gradient-to-br from-white/40 to-white/10 rounded-full z-0 shadow-inner blur-[0.5px]" />
      )}
      {f === 12 && (s === 3 || s === 2) && (
        <div className="absolute w-4 h-4 bg-gradient-to-br from-white/40 to-white/10 rounded-full z-0 shadow-inner blur-[0.5px]" />
      )}

      {/* 5. The Note Indicator (Interaction) */}
      <div className={`relative transition-all duration-200 ${dotClass} flex items-center justify-center z-30`}>
         {(status === 'chord-tone' || status === 'target' || status === 'root') && (
           <span className="text-[12px] font-black text-black/90 tracking-tighter">{noteName}</span>
         )}
      </div>

    </div>
  );
};

export default Fretboard;
