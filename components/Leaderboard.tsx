import React, { useEffect, useState } from 'react';
import { db } from '../services/firebase';
import { collection, query, orderBy, limit, getDocs } from 'firebase/firestore';

interface Player {
  uid: string;
  displayName: string;
  photoURL?: string;
  highScore: number;
}

interface LeaderboardProps {
  onClose: () => void;
}

const Leaderboard: React.FC<LeaderboardProps> = ({ onClose }) => {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchLeaderboard = async () => {
      try {
        // Consultar los 10 mejores puntajes
        const q = query(
          collection(db, "users"),
          orderBy("highScore", "desc"),
          limit(10)
        );

        const querySnapshot = await getDocs(q);
        const topPlayers: Player[] = [];
        
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          topPlayers.push({
            uid: doc.id,
            displayName: data.displayName || "Anónimo",
            photoURL: data.photoURL,
            highScore: data.highScore || 0
          });
        });

        setPlayers(topPlayers);
      } catch (error) {
        console.error("Error cargando ranking:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchLeaderboard();
  }, []);

  return (
    <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-[#1a1c23] border border-green-500/30 rounded-xl max-w-md w-full p-6 relative shadow-[0_0_30px_rgba(34,197,94,0.2)]">
        
        {/* Botón Cerrar */}
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors"
        >
          <span className="material-symbols-outlined">close</span>
        </button>

        <h2 className="text-2xl font-bold text-center mb-6 text-green-400 tracking-wider flex items-center justify-center gap-2">
          <span className="material-symbols-outlined">trophy</span>
          TOP 10 MAESTROS
        </h2>

        {loading ? (
          <div className="text-center py-8 text-gray-400 animate-pulse">
            Consultando la base de datos...
          </div>
        ) : (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
            {players.map((player, index) => (
              <div 
                key={player.uid} 
                className={`flex items-center justify-between p-3 rounded-lg border transition-all ${
                  index === 0 ? 'bg-yellow-900/20 border-yellow-500/50' : 
                  index === 1 ? 'bg-gray-700/30 border-gray-400/50' :
                  index === 2 ? 'bg-orange-900/20 border-orange-500/50' :
                  'bg-gray-800/30 border-gray-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  {/* Número de posición */}
                  <span className={`font-bold w-6 text-center text-lg ${
                    index === 0 ? 'text-yellow-400' :
                    index === 1 ? 'text-gray-300' :
                    index === 2 ? 'text-orange-400' :
                    'text-gray-600'
                  }`}>
                    {index + 1}
                  </span>

                  {/* Foto o Inicial */}
                  {player.photoURL ? (
                    <img src={player.photoURL} alt="Avatar" className="w-8 h-8 rounded-full border border-gray-600" />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center text-xs text-white font-bold">
                      {player.displayName[0]?.toUpperCase()}
                    </div>
                  )}

                  {/* Nombre */}
                  <span className="text-gray-200 truncate max-w-[140px] text-sm font-medium">
                    {player.displayName}
                  </span>
                </div>

                {/* Puntaje */}
                <span className="font-mono text-green-400 font-bold">
                  {player.highScore} pts
                </span>
              </div>
            ))}
            
            {players.length === 0 && (
              <p className="text-center text-gray-500 py-4">Aún no hay récords.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default Leaderboard;