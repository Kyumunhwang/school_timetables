import { useEffect, useRef, useState } from 'react';
import { ConflictPanel } from './components/ConflictPanel';
import { EntityModals } from './components/EntityModals';
import { PrintSheetView, type PrintTarget } from './components/PrintSheetView';
import { SolverModal } from './components/SolverModal';
import { StatusBar } from './components/StatusBar';
import { TimetableGrid } from './components/TimetableGrid';
import { TopRibbon } from './components/TopRibbon';
import { UnplacedTray } from './components/UnplacedTray';
import { useTimetableStore } from './store/useTimetableStore';
import type { WorkerOutboundMessage } from './worker/solver.worker';

export function App() {
  const project = useTimetableStore((s) => s.project);
  const selectedCardId = useTimetableStore((s) => s.selectedCardId);
  const setSelectedCardId = useTimetableStore((s) => s.setSelectedCardId);
  const setDraggingCardId = useTimetableStore((s) => s.setDraggingCardId);
  const unplaceCard = useTimetableStore((s) => s.unplaceCard);
  const undo = useTimetableStore((s) => s.undo);
  const redo = useTimetableStore((s) => s.redo);
  const applySolvedCards = useTimetableStore((s) => s.applySolvedCards);
  const applyDoublePeriodSuggestions = useTimetableStore((s) => s.applyDoublePeriodSuggestions);
  const setSolverRunning = useTimetableStore((s) => s.setSolverRunning);

  const [showConflicts, setShowConflicts] = useState(false);
  const [showSolverModal, setShowSolverModal] = useState(false);
  const [printTarget, setPrintTarget] = useState<PrintTarget>('current');
  const workerRef = useRef<Worker | null>(null);

  const handlePrint = (target: PrintTarget) => {
    setPrintTarget(target);
    setTimeout(() => {
      window.print();
    }, 60);
  };

  // Global keyboard shortcuts: Ctrl+Z, Ctrl+Y, Delete/Backspace, Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedCardId) {
        e.preventDefault();
        unplaceCard(selectedCardId);
        setSelectedCardId(null);
      } else if (e.key === 'Escape') {
        setSelectedCardId(null);
        setDraggingCardId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redo, selectedCardId, setDraggingCardId, setSelectedCardId, undo, unplaceCard]);

  const startSolver = (mode: 'test' | 'generate', overrideProject = project) => {
    if (workerRef.current) {
      workerRef.current.terminate();
    }
    const worker = new Worker(new URL('./worker/solver.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;
    setShowSolverModal(true);
    setSolverRunning(true, null, []);

    worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data;
      if (msg.type === 'PROGRESS') {
        setSolverRunning(true, msg.progress);
      } else if (msg.type === 'RESULT') {
        if (msg.result.cards) {
          applySolvedCards(msg.result.cards);
        }
        setSolverRunning(false, msg.result.progress, msg.result.diagnostics);
        if (msg.result.diagnostics.length > 0) {
          setShowConflicts(true);
        }
        worker.terminate();
        workerRef.current = null;
      }
    };

    worker.postMessage({ type: 'START', project: overrideProject, mode });
  };

  const cancelSolver = () => {
    if (workerRef.current) {
      workerRef.current.postMessage({ type: 'CANCEL' });
    }
  };

  return (
    <div className="app-shell" data-print-mode={printTarget === 'current' ? 'current' : 'batch'}>
      <TopRibbon
        onStartSolver={startSolver}
        onToggleConflicts={() => setShowConflicts((v) => !v)}
        showConflicts={showConflicts}
        onPrint={handlePrint}
      />

      <main className="workspace-main">
        <div className="grid-and-inspector">
          <TimetableGrid />
          {showConflicts && <ConflictPanel onClose={() => setShowConflicts(false)} />}
        </div>
        <UnplacedTray />
      </main>

      {printTarget !== 'current' && <PrintSheetView project={project} target={printTarget} />}

      <StatusBar />
      <EntityModals />
      {showSolverModal && (
        <SolverModal
          onCancel={cancelSolver}
          onClose={() => {
            setShowSolverModal(false);
            setSolverRunning(false, null);
          }}
          onApplySuggestionsAndRegenerate={(suggestions) => {
            const updatedProject = applyDoublePeriodSuggestions(suggestions);
            startSolver('generate', updatedProject);
          }}
        />
      )}
    </div>
  );
}

export default App;
