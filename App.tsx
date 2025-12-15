import React, { useState, useEffect } from 'react';
import { Scene3D } from './components/Scene3D';
import { UIOverlay } from './components/UIOverlay';

function App() {
  const [loading, setLoading] = useState(true);
  const [uiHidden, setUiHidden] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<FileList | null>(null);

  const handleLoaded = () => {
    // Artificial delay for smooth intro
    setTimeout(() => setLoading(false), 1000);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h') {
        setUiHidden(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="w-full h-screen bg-black overflow-hidden font-sans">
      <Scene3D 
        onLoaded={handleLoaded} 
        newImages={uploadedFiles} 
      />
      <UIOverlay 
        loading={loading}
        isHidden={uiHidden}
        onUpload={(files) => setUploadedFiles(files)}
      />
    </div>
  );
}

export default App;