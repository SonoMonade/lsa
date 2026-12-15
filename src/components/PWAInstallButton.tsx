import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-brand bg-brand/8 hover:bg-brand/15 rounded-lg transition-colors whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        Installa App (PWA)
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-ink-muted border border-line hover:bg-canvas rounded-lg transition-colors whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        {isIOS ? 'Installa su iPhone/iPad' : 'Installa sul dispositivo'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-surface border border-line rounded-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-ink">
              Installa LSA 100celle sul telefono o tablet
            </h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              {isIOS
                ? 'Su Safari tocca il pulsante Condividi nella barra in basso e scegli "Aggiungi alla schermata Home". L’app funzionerà a schermo intero anche offline in dispensa e cantina.'
                : 'Apri il menu del browser (tre puntini in alto) e seleziona "Installa app" o "Aggiungi a schermata Home" per usare il gestionale senza store e anche offline.'}
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 text-sm font-medium text-brand-ink bg-brand rounded-lg hover:opacity-90 transition-colors"
            >
              Ho capito
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-warn text-white text-xs font-medium shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      Modalità Offline — I dati vengono salvati in locale e sincronizzati al ritorno del segnale.
    </div>
  );
};
