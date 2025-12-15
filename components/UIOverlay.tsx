import React from 'react';
import { Upload, Hand, EyeOff } from 'lucide-react';

interface UIOverlayProps {
  onUpload: (files: FileList) => void;
  isHidden: boolean;
  loading: boolean;
}

export const UIOverlay: React.FC<UIOverlayProps> = ({ onUpload, isHidden, loading }) => {
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUpload(e.target.files);
    }
  };

  if (loading) {
    return (
      <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black transition-opacity duration-1000">
        <div className="w-12 h-12 rounded-full border border-yellow-900/20 border-t-[#d4af37] animate-spin mb-6"></div>
        <div className="text-[#d4af37] text-sm tracking-[0.3em] font-serif uppercase animate-pulse">
          Loading Holiday Magic
        </div>
      </div>
    );
  }

  return (
    <div className={`absolute inset-0 z-10 pointer-events-none flex flex-col items-center pt-10 transition-opacity duration-500 ${isHidden ? 'opacity-0' : 'opacity-100'}`}>
      <h1 className="font-serif text-5xl md:text-7xl text-transparent bg-clip-text bg-gradient-to-b from-white to-[#eebb66] tracking-[0.15em] drop-shadow-[0_0_50px_rgba(252,238,167,0.4)] text-center px-4">
        Merry Christmas
      </h1>

      <div className={`mt-12 text-center transition-opacity duration-500 pointer-events-auto ${isHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
        <label className="group relative inline-flex items-center justify-center gap-3 px-8 py-3 bg-neutral-900/60 border border-[#d4af37]/40 text-[#d4af37] uppercase tracking-[0.2em] text-xs cursor-pointer backdrop-blur-md hover:bg-[#d4af37] hover:text-black transition-all duration-300 shadow-[0_0_15px_rgba(0,0,0,0.5)] hover:shadow-[0_0_25px_rgba(212,175,55,0.4)]">
          <Upload className="w-4 h-4" />
          <span>Add Memories</span>
          <input 
            type="file" 
            multiple 
            accept="image/*" 
            className="hidden" 
            onChange={handleFileChange}
          />
        </label>
        
        <div className="flex flex-col gap-2 mt-4 items-center">
            <div className="text-[#d4af37]/50 text-[10px] tracking-widest uppercase flex items-center gap-2">
                <Hand className="w-3 h-3" /> Show hand to control rotation
            </div>
            <div className="text-[#d4af37]/50 text-[10px] tracking-widest uppercase flex items-center gap-2">
                <EyeOff className="w-3 h-3" /> Press 'H' to Hide Controls
            </div>
        </div>
      </div>
    </div>
  );
};