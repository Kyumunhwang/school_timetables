import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Download,
  Eraser,
  FilePlus2,
  FileText,
  FolderOpen,
  LayoutGrid,
  Play,
  Printer,
  Redo2,
  School,
  Sliders,
  Sparkles,
  TableProperties,
  Undo2,
  Unlock,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import manualMarkdown from '../../USER_MANUAL.md?raw';
import { useTimetableStore } from '../store/useTimetableStore';
import {
  exportTimetableToCsv,
  importProjectFromCsv,
  parseProjectFromJson,
  serializeProjectToJson,
  triggerFileDownload,
} from '../utils/exportUtils';
import {
  createEmptyProject,
  createMediumSchoolProject,
  createSmallDemoProject,
} from '../utils/samplePresets';
import type { PrintTarget } from './PrintSheetView';

interface TopRibbonProps {
  onStartSolver: (mode: 'test' | 'generate') => void;
  onToggleConflicts: () => void;
  showConflicts: boolean;
  onPrint: (target: PrintTarget) => void;
}

export const TopRibbon: React.FC<TopRibbonProps> = ({
  onStartSolver,
  onToggleConflicts,
  showConflicts,
  onPrint,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const printMenuRef = useRef<HTMLDivElement>(null);
  const [showPrintMenu, setShowPrintMenu] = useState(false);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (printMenuRef.current && !printMenuRef.current.contains(e.target as Node)) {
        setShowPrintMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const project = useTimetableStore((s) => s.project);
  const viewMode = useTimetableStore((s) => s.viewMode);
  const setViewMode = useTimetableStore((s) => s.setViewMode);
  const undoStack = useTimetableStore((s) => s.undoStack);
  const redoStack = useTimetableStore((s) => s.redoStack);
  const undo = useTimetableStore((s) => s.undo);
  const redo = useTimetableStore((s) => s.redo);
  const loadProject = useTimetableStore((s) => s.loadProject);
  const setActiveEntityModal = useTimetableStore((s) => s.setActiveEntityModal);
  const clearUnlockedCards = useTimetableStore((s) => s.clearUnlockedCards);
  const unlockAllCards = useTimetableStore((s) => s.unlockAllCards);
  const isSolving = useTimetableStore((s) => s.isSolving);

  const handleOpenJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseProjectFromJson(String(reader.result));
        loadProject(parsed);
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Failed to load JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveJson = () => {
    const json = serializeProjectToJson(project);
    triggerFileDownload('timetable-project.json', json, 'application/json;charset=utf-8');
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = importProjectFromCsv(String(reader.result), project);
        loadProject(imported);
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Failed to import CSV file.');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleExportCsv = () => {
    const csv = exportTimetableToCsv(project);
    triggerFileDownload('timetable-export.csv', csv, 'text/csv;charset=utf-8');
  };

  return (
    <header className="ribbon-bar no-print">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={handleOpenJson}
      />
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        style={{ display: 'none' }}
        onChange={handleImportCsv}
      />

      {/* File Group */}
      <div className="ribbon-group">
        <div className="ribbon-buttons">
          <button
            className="btn"
            title="New Empty Project"
            onClick={() => {
              if (confirm('Create a new empty project? Unsaved changes can be undone or exported first.')) {
                loadProject(createEmptyProject());
              }
            }}
          >
            <FilePlus2 size={14} /> New
          </button>
          <button
            className="btn"
            title="Load Small Demo (3 Classes, 5 Teachers)"
            onClick={() => loadProject(createSmallDemoProject())}
          >
            <Sparkles size={14} /> Demo (S)
          </button>
          <button
            className="btn"
            title="Load Medium Demo (12 Classes, 20 Teachers)"
            onClick={() => loadProject(createMediumSchoolProject())}
          >
            <Sparkles size={14} /> Demo (M)
          </button>
          <button className="btn" title="Open JSON Project" onClick={() => fileInputRef.current?.click()}>
            <FolderOpen size={14} /> Open
          </button>
          <button className="btn" title="Save JSON Project" onClick={handleSaveJson}>
            <Download size={14} /> Save JSON
          </button>
          <button className="btn" title="Export CSV (Excel UTF-8 BOM)" onClick={handleExportCsv}>
            <Upload size={14} /> CSV
          </button>
          <button
            className="btn"
            title="Import Timetable from CSV File"
            onClick={() => csvInputRef.current?.click()}
          >
            <FolderOpen size={14} /> Import CSV
          </button>
          <div className="print-dropdown-wrapper" ref={printMenuRef}>
            <button
              className={`btn ${showPrintMenu ? 'btn-active' : ''}`}
              title="Print Timetables (All Classes / Teachers / Rooms)"
              onClick={() => setShowPrintMenu((v) => !v)}
            >
              <Printer size={14} /> Print <ChevronDown size={12} />
            </button>
            {showPrintMenu && (
              <div className="print-dropdown-menu">
                <button
                  className="print-dropdown-item"
                  onClick={() => {
                    setShowPrintMenu(false);
                    onPrint('classes');
                  }}
                >
                  <School size={14} /> All Classes ({project.classes.length})
                </button>
                <button
                  className="print-dropdown-item"
                  onClick={() => {
                    setShowPrintMenu(false);
                    onPrint('teachers');
                  }}
                >
                  <Users size={14} /> All Teachers ({project.teachers.length})
                </button>
                <button
                  className="print-dropdown-item"
                  onClick={() => {
                    setShowPrintMenu(false);
                    onPrint('classrooms');
                  }}
                >
                  <Building2 size={14} /> All Rooms ({project.classrooms.length})
                </button>
                <hr style={{ margin: '2px 0', border: 'none', borderTop: '1px solid #e2e8f0' }} />
                <button
                  className="print-dropdown-item"
                  onClick={() => {
                    setShowPrintMenu(false);
                    onPrint('current');
                  }}
                >
                  <LayoutGrid size={14} /> Current Grid View
                </button>
              </div>
            )}
          </div>
          <button
            className="btn"
            title="Download Detailed User Manual (Markdown)"
            onClick={() =>
              triggerFileDownload(
                'AutoTimetable_Studio_Manual.md',
                manualMarkdown,
                'text/markdown;charset=utf-8'
              )
            }
          >
            <FileText size={14} /> Manual
          </button>
        </div>
        <div className="ribbon-label">File &amp; Export</div>
      </div>

      {/* Data Group */}
      <div className="ribbon-group">
        <div className="ribbon-buttons">
          <button className="btn" onClick={() => setActiveEntityModal('school')}>
            <Sliders size={14} /> School
          </button>
          <button className="btn" onClick={() => setActiveEntityModal('subjects')}>
            <BookOpen size={14} /> Subjects
          </button>
          <button className="btn" onClick={() => setActiveEntityModal('classes')}>
            <School size={14} /> Classes
          </button>
          <button className="btn" onClick={() => setActiveEntityModal('classrooms')}>
            <Building2 size={14} /> Rooms
          </button>
          <button className="btn" onClick={() => setActiveEntityModal('teachers')}>
            <Users size={14} /> Teachers
          </button>
          <button className="btn" onClick={() => setActiveEntityModal('lessons')}>
            <TableProperties size={14} /> Lessons
          </button>
          <button
            className="btn"
            title="Configure Fixed Blocks (LTE, CA) & Elective Blocks (H9-H12)"
            onClick={() => setActiveEntityModal('rules')}
          >
            <Sliders size={14} /> Semester Rules
          </button>
        </div>
        <div className="ribbon-label">Data &amp; Constraints</div>
      </div>

      {/* Timetable / Solver Group */}
      <div className="ribbon-group">
        <div className="ribbon-buttons">
          <button
            className="btn"
            disabled={isSolving}
            onClick={() => onStartSolver('test')}
            title="Quick Feasibility & Test Generation"
          >
            <Play size={14} /> Test
          </button>
          <button
            className="btn btn-primary"
            disabled={isSolving}
            onClick={() => onStartSolver('generate')}
            title="Run Full Automatic Timetable Generation"
          >
            <Calendar size={14} /> Generate
          </button>
          <button
            className="btn btn-danger"
            onClick={() => clearUnlockedCards(false)}
            title="Clear Unlocked Cards to Tray"
          >
            <Eraser size={14} /> Clear
          </button>
          <button className="btn" onClick={unlockAllCards} title="Unlock All Locked Cards">
            <Unlock size={14} /> Unlock All
          </button>
          <button className="btn" disabled={undoStack.length === 0} onClick={undo} title="Undo (Ctrl+Z)">
            <Undo2 size={14} />
          </button>
          <button className="btn" disabled={redoStack.length === 0} onClick={redo} title="Redo (Ctrl+Y)">
            <Redo2 size={14} />
          </button>
          <button
            className={`btn ${showConflicts ? 'btn-active' : ''}`}
            onClick={onToggleConflicts}
            title="Toggle Verification & Conflicts Panel"
          >
            <CheckCircle2 size={14} /> Verify
          </button>
        </div>
        <div className="ribbon-label">Timetable</div>
      </div>

      {/* View Group */}
      <div className="ribbon-group">
        <div className="ribbon-buttons">
          <button
            className={`btn ${viewMode === 'classes' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('classes')}
          >
            <LayoutGrid size={14} /> Classes
          </button>
          <button
            className={`btn ${viewMode === 'teachers' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('teachers')}
          >
            <UserCheck size={14} /> Teachers
          </button>
          <button
            className={`btn ${viewMode === 'classrooms' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('classrooms')}
          >
            <Building2 size={14} /> Rooms
          </button>
          <button
            className={`btn ${viewMode === 'individual' ? 'btn-active' : ''}`}
            onClick={() => setViewMode('individual')}
          >
            <Calendar size={14} /> Weekly
          </button>
        </div>
        <div className="ribbon-label">View</div>
      </div>
    </header>
  );
};
