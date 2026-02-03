import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SAMPLE_SONG, parseChordPro } from './utils/chordPro';
import { ParsedSong, StyleSettings, Annotation, AnnotationType } from './types';
import Renderer from './components/Renderer';
import { generateSong } from './services/geminiService';
import { 
    Printer, Music, ArrowUp, ArrowDown, Wand2, 
    Layers, HelpCircle, Bold, Italic, Underline, Highlighter,
    Type, Hash, User, ChevronDown, FileDown, Loader2,
    Undo, Redo, Keyboard, AlignLeft, AlignCenter, AlignRight, Info, Check, RotateCcw,
    BetweenVerticalEnd, Palette, Layout, Eye, Plus, Minus, RefreshCcw, AlertTriangle, X,
    Pencil, Square, MousePointer2, Trash2, Maximize2, Type as TextIcon, MoveHorizontal, Save,
    History, Trash
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import JSZip from 'jszip';
import FileSaver from 'file-saver';

const FONTS = [
    { name: 'Inter (Sans)', value: 'Inter, sans-serif' },
    { name: 'Montserrat (Modern)', value: 'Montserrat, sans-serif' },
    { name: 'Open Sans (Clean)', value: 'Open Sans, sans-serif' },
    { name: 'Roboto Mono (Coding)', value: '"Roboto Mono", monospace' },
    { name: 'Merriweather (Classic)', value: '"Merriweather", serif' },
    { name: 'Lora (Elegant)', value: '"Lora", serif' },
    { name: 'PT Serif (Professional)', value: '"PT Serif", serif' },
];

const INITIAL_SETTINGS: StyleSettings = {
  fontFamily: 'Inter, sans-serif',
  fontSize: 12,
  sectionFontSize: 10,
  headingFontSize: 16,
  headingFontFamily: 'Inter, sans-serif',
  headingWeight: 'bold',
  commentColor: '#1e293b',
  commentWeight: 'bold',
  chordColor: '#ef4444', 
  lyricColor: '#1e293b', 
  headingColor: '#334155', 
  chordSizeRatio: 1.0,
  lineHeight: 1.3,
  sectionSpacing: 16,
  margins: { top: 0.75, bottom: 0.75, left: 0.75, right: 0.75 },
  paperSize: 'letter',
  customPageWidth: 8.5,
  customPageHeight: 11,
  showChords: true,
  showCapo: true,
  twoColumn: false,
  chordWeight: 'bold',
  lyricWeight: 'normal',
  highlightChords: false,
  transpose: 0,
  preventSectionSplitting: true,
  justification: 'left',
};

const STORAGE_KEYS = {
    SETTINGS: 'chordpro_settings_v1',
    SOURCE: 'chordpro_source_v1',
    ANNOTATIONS: 'chordpro_annotations_v1'
};

type EditorTool = 'none' | 'section' | 'title' | 'artist' | 'chorus_start' | 'chorus_end';

interface ZipState {
    active: boolean;
    currentKeyIndex: number; 
    zip: JSZip;
    progress: number;
}

const hexToRgb = (hex: string) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result ? {
        r: parseInt(result[1], 16),
        g: parseInt(result[2], 16),
        b: parseInt(result[3], 16)
    } : { r: 255, g: 255, b: 255 };
};

const rgbToHex = (r: number, g: number, b: number) => {
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
};

const getFillInfo = (fill: string | undefined) => {
    if (!fill || fill === 'transparent') return { hex: '#ffffff', alpha: 0 };
    if (fill.startsWith('rgba')) {
        const match = fill.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (match) {
            const r = parseInt(match[1]);
            const g = parseInt(match[2]);
            const b = parseInt(match[3]);
            const a = match[4] ? parseFloat(match[4]) : 1;
            return { hex: rgbToHex(r, g, b), alpha: a };
        }
    }
    return { hex: fill, alpha: 1 };
};

const getAnnoBounds = (anno: Annotation) => {
    if (anno.type === 'draw' && anno.points && anno.points.length > 0) {
        const xs = anno.points.map(p => p.x);
        const ys = anno.points.map(p => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    }
    return { x: anno.x, y: anno.y, width: anno.width || 0, height: anno.height || 0 };
};

interface ScrubbableInputProps {
    label: string;
    value: number;
    onChange: (val: number) => void;
    step?: number;
    min?: number;
    max?: number;
    precision?: number;
}

const ScrubbableInput: React.FC<ScrubbableInputProps> = ({ 
    label, value, onChange, step = 1, min = 0, max = 500, precision = 0 
}) => {
    const [isDragging, setIsDragging] = useState(false);
    const startX = useRef(0);
    const startValue = useRef(0);

    const handleMouseDown = (e: React.MouseEvent) => {
        startX.current = e.clientX;
        startValue.current = value;
        setIsDragging(true);

        const onMouseMove = (moveEvent: MouseEvent) => {
            const delta = moveEvent.clientX - startX.current;
            const sensitivity = 5; // px per step
            const steps = Math.floor(delta / sensitivity);
            let newValue = startValue.current + steps * step;
            newValue = Math.max(min, Math.min(max, newValue));
            onChange(Number(newValue.toFixed(precision)));
        };

        const onMouseUp = () => {
            setIsDragging(false);
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            document.body.style.cursor = 'default';
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        document.body.style.cursor = 'ew-resize';
    };

    return (
        <div 
            className={`flex flex-col gap-1 select-none group transition-all ${isDragging ? 'opacity-70' : ''}`}
        >
            <label 
                onMouseDown={handleMouseDown}
                className="text-[8px] font-black text-slate-400 uppercase flex items-center justify-between cursor-ew-resize hover:text-indigo-600 transition-colors"
            >
                <span>{label}</span>
                <MoveHorizontal size={10} className="opacity-0 group-hover:opacity-100 transition-opacity" />
            </label>
            <div className="relative">
                <input 
                    type="number" 
                    step={step}
                    value={value} 
                    onChange={(e) => onChange(Number(e.target.value))}
                    className="w-full text-xs p-3 bg-slate-50 border border-slate-100 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none transition-all cursor-ew-resize"
                    onMouseDown={handleMouseDown}
                />
            </div>
        </div>
    );
};

const App: React.FC = () => {
  const [sourceText, setSourceText] = useState(SAMPLE_SONG);
  const [parsedSong, setParsedSong] = useState<ParsedSong>(parseChordPro(SAMPLE_SONG));
  const [activeTab, setActiveTab] = useState<'editor' | 'preview'>('editor');
  const [isGenerating, setIsGenerating] = useState(false);
  const [promptTopic, setPromptTopic] = useState('');
  const [showPromptInput, setShowPromptInput] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [showPrintMenu, setShowPrintMenu] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  
  const [headerForm, setHeaderForm] = useState({
      title: '',
      artist: '',
      key: '',
      capo: ''
  });

  const [history, setHistory] = useState<string[]>([SAMPLE_SONG]);
  const [historyPtr, setHistoryPtr] = useState(0);
  const historyTimeoutRef = useRef<number | null>(null);
  
  const [zipState, setZipState] = useState<ZipState>({ active: false, currentKeyIndex: -1, zip: new JSZip(), progress: 0 });
  const [activeTool, setActiveTool] = useState<EditorTool>('none');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const printMenuRef = useRef<HTMLDivElement>(null);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  // Panning Refs
  const isPanning = useRef(false);
  const lastMousePos = useRef({ x: 0, y: 0 });

  const [settings, setSettings] = useState<StyleSettings>(INITIAL_SETTINGS);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [isAnnotationMode, setIsAnnotationMode] = useState(false);
  const [activeAnnotationType, setActiveAnnotationType] = useState<AnnotationType | null>(null);
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<string[]>([]);
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null);
  const [marqueeRect, setMarqueeRect] = useState<{ x: number, y: number, width: number, height: number, pageIndex: number } | null>(null);
  
  const [pendingRestoration, setPendingRestoration] = useState<{
      sourceText: string;
      settings: StyleSettings;
      annotations: Annotation[];
  } | null>(null);

  const [interactionState, setInteractionState] = useState<{
      type: 'drawing' | 'moving' | 'resizing' | 'marquee' | null;
      id: string | null;
      ids: string[] | null;
      pageIndex: number | null;
      startPageRect: { left: number; top: number; width: number; height: number } | null;
      startMouseRelX: number;
      startMouseRelY: number;
      startAnnosData: { id: string, x: number, y: number, points?: {x: number, y: number}[] }[] | null;
      startAnnoX: number;
      startAnnoY: number;
      startAnnoW: number;
      startAnnoH: number;
      offsetX: number; 
      offsetY: number;
  }>({
      type: null, id: null, ids: null, pageIndex: null, startPageRect: null, 
      startMouseRelX: 0, startMouseRelY: 0, 
      startAnnosData: null,
      startAnnoX: 0, startAnnoY: 0, 
      startAnnoW: 0, startAnnoH: 0,
      offsetX: 0, offsetY: 0
  });

  const [annotationStyle, setAnnotationStyle] = useState({
      color: '#ef4444',
      strokeWidth: 2,
      fillColor: 'rgba(255, 255, 255, 0)',
      fontSize: 12,
      textAlign: 'left' as 'left' | 'center' | 'right',
      opacity: 1,
      borderStyle: 'solid' as 'solid' | 'dashed' | 'dotted'
  });

  const [batchMode, setBatchMode] = useState(false);
  const batchKeys = Array.from({length: 12}, (_, i) => i - 5);

  // Persistence: Hydrate from LocalStorage
  useEffect(() => {
    const savedSource = localStorage.getItem(STORAGE_KEYS.SOURCE);
    const savedSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    const savedAnnos = localStorage.getItem(STORAGE_KEYS.ANNOTATIONS);

    if (savedSource || savedSettings || savedAnnos) {
        let parsedSettings = INITIAL_SETTINGS;
        let parsedAnnos = [];
        
        if (savedSettings) {
            try {
                parsedSettings = { ...INITIAL_SETTINGS, ...JSON.parse(savedSettings) };
            } catch (e) { console.error("Failed to parse settings", e); }
        }
        if (savedAnnos) {
            try {
                parsedAnnos = JSON.parse(savedAnnos);
            } catch (e) { console.error("Failed to parse annotations", e); }
        }

        if (savedSource) {
            setPendingRestoration({
                sourceText: savedSource,
                settings: parsedSettings,
                annotations: parsedAnnos
            });
            setShowRestoreModal(true);
            const generalOnly = { ...parsedSettings };
            setSettings({ ...generalOnly, transpose: 0 });
        } else {
            setSettings(parsedSettings);
            if (savedAnnos) setAnnotations(parsedAnnos);
        }
    }
  }, []);

  const handleAcceptRestore = () => {
    if (pendingRestoration) {
        setSourceText(pendingRestoration.sourceText);
        setHistory([pendingRestoration.sourceText]);
        setSettings(pendingRestoration.settings);
        setAnnotations(pendingRestoration.annotations);
    }
    setPendingRestoration(null);
    setShowRestoreModal(false);
  };

  const handleRejectRestore = () => {
    setSourceText(SAMPLE_SONG);
    setHistory([SAMPLE_SONG]);
    setSettings(prev => ({ ...prev, transpose: 0 }));
    setAnnotations([]);
    setPendingRestoration(null);
    setShowRestoreModal(false);
  };

  useEffect(() => {
      if (showRestoreModal) return;
      setSaveStatus('saving');
      const timer = setTimeout(() => {
          localStorage.setItem(STORAGE_KEYS.SOURCE, sourceText);
          localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
          localStorage.setItem(STORAGE_KEYS.ANNOTATIONS, JSON.stringify(annotations));
          setSaveStatus('saved');
          setTimeout(() => setSaveStatus('idle'), 2000);
      }, 1000);
      return () => clearTimeout(timer);
  }, [sourceText, settings, annotations, showRestoreModal]);

  const handleAnnotationDelete = useCallback((ids: string | string[]) => {
      const idArray = Array.isArray(ids) ? ids : [ids];
      setAnnotations(prev => prev.filter(a => !idArray.includes(a.id)));
      setSelectedAnnotationIds(prev => prev.filter(id => !idArray.includes(id)));
      if (editingAnnotationId && idArray.includes(editingAnnotationId)) setEditingAnnotationId(null);
  }, [editingAnnotationId]);

  useEffect(() => {
    const newParsed = parseChordPro(sourceText, settings.transpose);
    setParsedSong(newParsed);
    setHeaderForm({
        title: newParsed.metadata.title,
        artist: newParsed.metadata.artist,
        key: newParsed.metadata.key,
        capo: newParsed.metadata.capo
    });
  }, [sourceText, settings.transpose]);

  useEffect(() => {
      const handleClickOutside = (event: MouseEvent) => {
          if (printMenuRef.current && !printMenuRef.current.contains(event.target as Node)) {
              setShowPrintMenu(false);
          }
      };
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Zoom & Pan wheel handler
  useEffect(() => {
    const container = previewContainerRef.current;
    if (!container) return;

    const handleWheel = (e: WheelEvent) => {
        e.preventDefault();
        
        if (e.ctrlKey || e.metaKey) {
            e.stopPropagation();
            const delta = e.deltaY > 0 ? -0.1 : 0.1;
            setZoomLevel(prev => {
                const next = Number((prev + delta).toFixed(1));
                return Math.min(Math.max(0.3, next), 2.0);
            });
        } else {
            // Adjust sensitivity if needed
            setPan(prev => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
        }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, []);

  // Pan logic
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
        if (isPanning.current) {
            e.preventDefault();
            const dx = e.clientX - lastMousePos.current.x;
            const dy = e.clientY - lastMousePos.current.y;
            lastMousePos.current = { x: e.clientX, y: e.clientY };
            setPan(prev => ({ x: prev.x + dx, y: prev.y + dy }));
        }
    };

    const handleGlobalMouseUp = (e: MouseEvent) => {
        if (isPanning.current) {
             isPanning.current = false;
             document.body.style.cursor = '';
        }
    };
    
    window.addEventListener('mousemove', handleGlobalMouseMove);
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => {
        window.removeEventListener('mousemove', handleGlobalMouseMove);
        window.removeEventListener('mouseup', handleGlobalMouseUp);
    }
  }, []);

  const handlePanMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1) { // Middle mouse button
        e.preventDefault();
        isPanning.current = true;
        lastMousePos.current = { x: e.clientX, y: e.clientY };
        document.body.style.cursor = 'grabbing';
    }
  };

  useEffect(() => {
      const handleGlobalKeyDown = (e: KeyboardEvent) => {
          if (e.ctrlKey || e.metaKey) {
              if (e.key === '=' || e.key === '+') {
                  e.preventDefault();
                  setZoomLevel(z => Math.min(z + 0.1, 2.0));
              } else if (e.key === '-') {
                  e.preventDefault();
                  setZoomLevel(z => Math.max(z - 0.1, 0.3));
              } else if (e.key === '0') {
                  e.preventDefault();
                  setZoomLevel(1);
                  setPan({ x: 0, y: 0 });
              }
          }
          if (e.key === 'Delete' || e.key === 'Backspace') {
             const isInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName || '');
             if (selectedAnnotationIds.length > 0 && isAnnotationMode && !isInput) {
                 handleAnnotationDelete(selectedAnnotationIds);
             }
          }
      };
      window.addEventListener('keydown', handleGlobalKeyDown);
      return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [selectedAnnotationIds, isAnnotationMode, handleAnnotationDelete]);

  const handlePageMouseDown = useCallback((e: React.MouseEvent, pageIndex: number) => {
      if (!isAnnotationMode) return;
      if (e.button !== 0) return;

      const target = e.target as HTMLElement;
      const pageEl = target.closest('.page') as HTMLElement;
      if (!pageEl) return;
      
      const pageRect = pageEl.getBoundingClientRect();
      const relX = ((e.clientX - pageRect.left) / pageRect.width) * 100;
      const relY = ((e.clientY - pageRect.top) / pageRect.height) * 100;
      const startPageRect = { left: pageRect.left, top: pageRect.top, width: pageRect.width, height: pageRect.height };

      const isMultiSelect = e.shiftKey || e.ctrlKey || e.metaKey;

      const resizeHandle = target.closest('[data-action="resize"]');
      if (resizeHandle) {
          const id = (resizeHandle as HTMLElement).dataset.id!;
          const anno = annotations.find(a => a.id === id);
          if (anno) {
              e.preventDefault();
              setInteractionState({
                  type: 'resizing', id, ids: null, pageIndex, startPageRect,
                  startMouseRelX: relX, startMouseRelY: relY,
                  startAnnosData: null,
                  startAnnoX: anno.x, startAnnoY: anno.y,
                  startAnnoW: anno.width || 0, startAnnoH: anno.height || 0,
                  offsetX: 0, offsetY: 0
              });
              if (!selectedAnnotationIds.includes(id)) {
                  setSelectedAnnotationIds([id]);
              }
              setActiveAnnotationType(anno.type);
              return;
          }
      }

      const hitAnnoEl = target.closest('[data-annotation-id]') as HTMLElement;
      const hitId = hitAnnoEl?.dataset.annotationId;
      const hitAnno = hitId ? annotations.find(a => a.id === hitId) : null;

      if (hitAnno && hitId) {
          let newSelection = [...selectedAnnotationIds];
          if (isMultiSelect) {
              if (newSelection.includes(hitId)) {
                  newSelection = newSelection.filter(id => id !== hitId);
              } else {
                  newSelection.push(hitId);
              }
          } else {
              if (!newSelection.includes(hitId)) {
                  newSelection = [hitId];
              }
          }
          setSelectedAnnotationIds(newSelection);

          const startAnnosData = annotations
              .filter(a => newSelection.includes(a.id))
              .map(a => ({ 
                  id: a.id, 
                  x: a.x, 
                  y: a.y, 
                  points: a.points ? [...a.points] : undefined 
              }));

          setInteractionState({
              type: 'moving', id: hitId, ids: newSelection, pageIndex, startPageRect,
              startMouseRelX: relX, startMouseRelY: relY,
              startAnnosData,
              startAnnoX: hitAnno.x, startAnnoY: hitAnno.y,
              startAnnoW: hitAnno.width || 0, startAnnoH: hitAnno.height || 0,
              offsetX: relX - hitAnno.x,
              offsetY: relY - hitAnno.y
          });
          setActiveAnnotationType(hitAnno.type);
          return;
      }

      if (!isMultiSelect) {
          setSelectedAnnotationIds([]);
      }

      if (activeAnnotationType) {
          const id = Math.random().toString(36).substr(2, 9);
          const newAnno: Annotation = {
              id,
              type: activeAnnotationType,
              pageIndex,
              x: relX,
              y: relY,
              width: 0.1,
              height: 0.1,
              content: activeAnnotationType === 'text' ? '[G]New Textbox\nDouble click to edit' : '',
              points: activeAnnotationType === 'draw' ? [{ x: relX, y: relY }] : [],
              style: { ...annotationStyle }
          };
          setAnnotations(prev => [...prev, newAnno]);
          setInteractionState({
              type: 'drawing', id, ids: null, pageIndex, startPageRect,
              startMouseRelX: relX, startMouseRelY: relY,
              startAnnosData: null,
              startAnnoX: relX, startAnnoY: relY,
              startAnnoW: 0.1, startAnnoH: 0.1,
              offsetX: 0, offsetY: 0
          });
          setSelectedAnnotationIds([id]);
      } else if (activeAnnotationType === null) {
          setInteractionState({
              type: 'marquee', id: null, ids: null, pageIndex, startPageRect,
              startMouseRelX: relX, startMouseRelY: relY,
              startAnnosData: null,
              startAnnoX: relX, startAnnoY: relY,
              startAnnoW: 0, startAnnoH: 0,
              offsetX: 0, offsetY: 0
          });
          setMarqueeRect({ x: relX, y: relY, width: 0, height: 0, pageIndex });
      }
  }, [annotations, isAnnotationMode, activeAnnotationType, annotationStyle, selectedAnnotationIds]);

  const handlePageMouseMove = useCallback((e: React.MouseEvent) => {
      if (!interactionState.type || !interactionState.startPageRect) return;

      const { type, id, ids, pageIndex, startPageRect, startMouseRelX, startMouseRelY, startAnnoX, startAnnoY, startAnnoW, startAnnoH, offsetX, offsetY, startAnnosData } = interactionState;
      
      const currentRelX = ((e.clientX - startPageRect.left) / startPageRect.width) * 100;
      const currentRelY = ((e.clientY - startPageRect.top) / startPageRect.height) * 100;
      const deltaRelX = currentRelX - startMouseRelX;
      const deltaRelY = currentRelY - startMouseRelY;

      if (type === 'marquee' && pageIndex !== null) {
          const x = Math.min(startAnnoX, currentRelX);
          const y = Math.min(startAnnoY, currentRelY);
          const width = Math.abs(currentRelX - startAnnoX);
          const height = Math.abs(currentRelY - startAnnoY);
          setMarqueeRect({ x, y, width, height, pageIndex });

          const isMultiSelect = e.shiftKey || e.ctrlKey || e.metaKey;
          const insideIds = annotations
            .filter(a => {
                if (a.pageIndex !== pageIndex) return false;
                const b = getAnnoBounds(a);
                return !(
                    b.x > x + width || 
                    b.x + b.width < x || 
                    b.y > y + height || 
                    b.y + b.height < y
                );
            })
            .map(a => a.id);
          
          if (isMultiSelect) {
              const combined = Array.from(new Set([...selectedAnnotationIds, ...insideIds]));
              setSelectedAnnotationIds(combined);
          } else {
              setSelectedAnnotationIds(insideIds);
          }
          return;
      }

      setAnnotations(prev => prev.map(a => {
          if (type === 'moving' && ids?.includes(a.id) && startAnnosData) {
              const startData = startAnnosData.find(d => d.id === a.id);
              if (!startData) return a;
              if (a.type === 'draw' && startData.points) {
                  return { 
                      ...a, 
                      points: startData.points.map(p => ({ x: p.x + deltaRelX, y: p.y + deltaRelY }))
                  };
              }
              return { ...a, x: startData.x + deltaRelX, y: startData.y + deltaRelY };
          }

          if (a.id !== id) return a;
          
          if (type === 'drawing') {
              if (a.type === 'rect' || a.type === 'text') {
                  const x = Math.min(startAnnoX, currentRelX);
                  const y = Math.min(startAnnoY, currentRelY);
                  const width = Math.max(0.1, Math.abs(currentRelX - startAnnoX));
                  const height = Math.max(0.1, Math.abs(currentRelY - startAnnoY));
                  return { ...a, x, y, width, height };
              }
              if (a.type === 'draw') {
                  const lastPoint = a.points![a.points!.length - 1];
                  const dist = Math.sqrt(Math.pow(currentRelX - lastPoint.x, 2) + Math.pow(currentRelY - lastPoint.y, 2));
                  if (dist > 0.4) {
                      return { ...a, points: [...(a.points || []), { x: currentRelX, y: currentRelY }] };
                  }
                  return a;
              }
          }

          if (type === 'resizing') {
              return { 
                ...a, 
                width: Math.max(0.5, startAnnoW + deltaRelX), 
                height: Math.max(0.5, startAnnoH + deltaRelY) 
              };
          }

          return a;
      }));
  }, [interactionState, annotations, selectedAnnotationIds]);

  const handlePageMouseUp = useCallback(() => {
      if (interactionState.type === 'drawing') {
          setAnnotations(prev => prev.map(a => {
              if (a.id !== interactionState.id) return a;
              if (a.type === 'text' && (a.width || 0) < 2 && (a.height || 0) < 2) {
                  return { ...a, width: 25, height: 10 };
              }
              if (a.type === 'rect' && (a.width || 0) < 1 && (a.height || 0) < 1) {
                  return { ...a, width: 10, height: 10 };
              }
              return a;
          }));
      }
      setInteractionState(prev => ({ ...prev, type: null, id: null, ids: null, pageIndex: null, startPageRect: null, startAnnosData: null }));
      setMarqueeRect(null);
  }, [interactionState.id, interactionState.type]);

  const handlePageDoubleClick = useCallback((e: React.MouseEvent) => {
    if (!isAnnotationMode) return;
    const target = e.target as HTMLElement;
    const annoEl = target.closest('[data-annotation-id]') as HTMLElement;
    if (annoEl) {
        const id = annoEl.dataset.annotationId!;
        const anno = annotations.find(a => a.id === id);
        if (anno && anno.type === 'text') {
            setEditingAnnotationId(id);
        }
    }
  }, [isAnnotationMode, annotations]);

  const handlePageContextMenu = useCallback((e: React.MouseEvent) => {
      if (!isAnnotationMode) return;
      const target = e.target as HTMLElement;
      const hitAnnoEl = target.closest('[data-annotation-id]') as HTMLElement;
      const hitId = hitAnnoEl?.dataset.annotationId;
      if (hitId) {
          e.preventDefault();
          handleAnnotationDelete(hitId);
      }
  }, [isAnnotationMode, handleAnnotationDelete]);

  useEffect(() => {
    if (!zipState.active || zipState.currentKeyIndex === -1) return;

    const processKey = async () => {
        await new Promise(resolve => setTimeout(resolve, 500)); 
        const container = document.getElementById('zip-render-target');
        if (!container) return;
        const pages = container.querySelectorAll('.page');
        if (pages.length === 0) return;

        const pdf = new jsPDF({
            orientation: 'p',
            unit: 'pt',
            format: settings.paperSize === 'custom' 
                ? [settings.customPageWidth * 72, settings.customPageHeight * 72] 
                : settings.paperSize
        });

        for (let i = 0; i < pages.length; i++) {
            const pageEl = pages[i] as HTMLElement;
            if (i > 0) pdf.addPage();
            const canvas = await html2canvas(pageEl, { scale: 2, useCORS: true, logging: false });
            const imgData = canvas.toDataURL('image/jpeg', 0.95);
            pdf.addImage(imgData, 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight());
        }

        const keyVal = batchKeys[zipState.currentKeyIndex];
        const keyLabel = keyVal > 0 ? `+${keyVal}` : keyVal.toString();
        const fileName = `${parsedSong.metadata.title.replace(/[^a-z0-9]/gi, '_') || 'Song'}_Key_${keyLabel}.pdf`;
        zipState.zip.file(fileName, pdf.output('blob'));

        if (zipState.currentKeyIndex < batchKeys.length - 1) {
            setZipState(prev => ({
                ...prev,
                currentKeyIndex: prev.currentKeyIndex + 1,
                progress: Math.round(((prev.currentKeyIndex + 2) / batchKeys.length) * 100)
            }));
        } else {
            const zipContent = await zipState.zip.generateAsync({ type: "blob" });
            FileSaver.saveAs(zipContent, `${parsedSong.metadata.title.replace(/[^a-z0-9]/gi, '_') || 'Song'}_AllKeys.zip`);
            setZipState(prev => ({ ...prev, active: false, currentKeyIndex: -1, progress: 0 }));
        }
    };
    processKey();
  }, [zipState.currentKeyIndex, zipState.active, settings.paperSize, settings.customPageWidth, settings.customPageHeight, batchKeys, parsedSong.metadata.title, zipState.zip]);

  useEffect(() => {
    if (!isExportingPdf) return;

    const generatePdf = async () => {
        // Wait for render
        await new Promise(resolve => setTimeout(resolve, 500)); 
        const container = document.getElementById('single-export-target');
        if (!container) {
            setIsExportingPdf(false);
            return;
        }

        const pages = container.querySelectorAll('.page');
        if (pages.length === 0) {
            setIsExportingPdf(false);
            return;
        }

        const pdf = new jsPDF({
            orientation: 'p',
            unit: 'pt',
            format: settings.paperSize === 'custom' 
                ? [settings.customPageWidth * 72, settings.customPageHeight * 72] 
                : settings.paperSize
        });

        for (let i = 0; i < pages.length; i++) {
            const pageEl = pages[i] as HTMLElement;
            if (i > 0) pdf.addPage();
            
            try {
                const canvas = await html2canvas(pageEl, { 
                    scale: 2, 
                    useCORS: true, 
                    logging: false,
                    backgroundColor: '#ffffff'
                });
                const imgData = canvas.toDataURL('image/jpeg', 0.95);
                pdf.addImage(imgData, 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight());
            } catch (err) {
                console.error("Error generating PDF page", err);
            }
        }

        const keyLabel = settings.transpose !== 0 ? `_${settings.transpose > 0 ? '+' : ''}${settings.transpose}` : '';
        const safeTitle = parsedSong.metadata.title.replace(/[^a-z0-9]/gi, '_') || 'Song';
        const fileName = `${safeTitle}${keyLabel}.pdf`;
        pdf.save(fileName);

        setIsExportingPdf(false);
    };
    generatePdf();
  }, [isExportingPdf, settings, parsedSong.metadata.title]);

  const startZipGeneration = () => {
      setShowPrintMenu(false);
      setZipState({ active: true, currentKeyIndex: 0, zip: new JSZip(), progress: 0 });
  };

  const handlePrintCurrent = () => {
    setShowPrintMenu(false);
    setIsExportingPdf(true);
  };

  const toggleBatchMode = () => {
      setBatchMode(!batchMode);
      if (!batchMode) setActiveTab('preview');
  };

  const handleAiGenerate = async () => {
    if (!promptTopic) return;
    setIsGenerating(true);
    try {
        const chordPro = await generateSong(promptTopic);
        setSourceText(chordPro);
        setHistory(prev => [...prev.slice(0, historyPtr + 1), chordPro]);
        setHistoryPtr(prev => prev + 1);
        setShowPromptInput(false);
        setActiveTab('preview');
        setSettings(s => ({...s, transpose: 0}));
    } catch (e) {
        alert("Failed to generate song. Ensure API Key is set.");
    } finally {
        setIsGenerating(false);
    }
  };

  const updateSetting = <K extends keyof StyleSettings>(key: K, value: StyleSettings[K]) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };
  
  const updateMargin = (side: keyof StyleSettings['margins'], value: number) => {
      setSettings(prev => ({ ...prev, margins: { ...prev.margins, [side]: value } }));
  };

  const commitToHistory = (newText: string) => {
      setHistory(prev => {
          if (prev[historyPtr] === newText) return prev;
          const next = [...prev.slice(0, historyPtr + 1), newText];
          setHistoryPtr(next.length - 1);
          return next;
      });
  };

  const handleUndo = () => {
      if (historyPtr > 0) {
          const newPtr = historyPtr - 1;
          setHistoryPtr(newPtr);
          setSourceText(history[newPtr]);
      }
  };

  const handleRedo = () => {
      if (historyPtr < history.length - 1) {
          const newPtr = historyPtr + 1;
          setHistoryPtr(newPtr);
          setSourceText(history[newPtr]);
      }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const val = e.target.value;
      setSourceText(val);
      if (historyTimeoutRef.current) clearTimeout(historyTimeoutRef.current);
      historyTimeoutRef.current = window.setTimeout(() => {
          commitToHistory(val);
      }, 1000); 
  };

  const insertTag = (startTag: string, endTag: string) => {
    if (!textareaRef.current) return;
    const textarea = textareaRef.current;
    const selStart = textarea.selectionStart;
    const selEnd = textarea.selectionEnd;
    const text = textarea.value;
    if (selStart === selEnd) return;

    const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const sTagEsc = escapeRegex(startTag);
    const eTagEsc = escapeRegex(endTag);
    const tagRegex = new RegExp(`${sTagEsc}|${eTagEsc}`, 'g');
    const stripTags = (s: string) => s.replace(tagRegex, '');

    const tokens: { type: 'text' | 'special', content: string, start: number, end: number }[] = [];
    const tokenRegex = /(\[[^\]]*\]|\{[^\}]*\}|\n)/g;
    let lastIdx = 0;
    let match;
    while ((match = tokenRegex.exec(text)) !== null) {
        if (match.index > lastIdx) {
            tokens.push({ type: 'text', content: text.substring(lastIdx, match.index), start: lastIdx, end: match.index });
        }
        tokens.push({ type: 'special', content: match[0], start: match.index, end: tokenRegex.lastIndex });
        lastIdx = tokenRegex.lastIndex;
    }
    if (lastIdx < text.length) {
        tokens.push({ type: 'text', content: text.substring(lastIdx), start: lastIdx, end: text.length });
    }

    const affectedTokens = tokens.filter(t => t.start < selEnd && t.end > selStart);
    const lyricTokensInSelection = affectedTokens.filter(t => t.type === 'text');
    const shouldRemove = lyricTokensInSelection.length > 0 && lyricTokensInSelection.every(t => {
        const sliceStart = Math.max(t.start, selStart);
        const sliceEnd = Math.min(t.end, selEnd);
        const slice = text.substring(sliceStart, sliceEnd).trim();
        return slice === '' || (slice.startsWith(startTag) && slice.endsWith(endTag));
    });

    let newTotalStart = 0;
    let newTotalInside = 0;
    const result: string[] = [];
    
    tokens.forEach(t => {
        if (t.end <= selStart) {
            result.push(t.content);
            newTotalStart += t.content.length;
            return;
        }
        if (t.start >= selEnd) {
            result.push(t.content);
            return;
        }

        if (t.type === 'special') {
            result.push(t.content);
            const partBefore = Math.max(0, selStart - t.start);
            const partInside = Math.min(t.end, selEnd) - Math.max(t.start, selStart);
            newTotalStart += partBefore;
            newTotalInside += partInside;
        } else {
            const chunkStart = t.start;
            const chunkEnd = t.end;
            if (chunkStart < selStart) {
                const prefix = text.substring(chunkStart, selStart);
                result.push(prefix);
                newTotalStart += prefix.length;
            }
            const activeStart = Math.max(chunkStart, selStart);
            const activeEnd = Math.min(chunkEnd, selEnd);
            let activeText = text.substring(activeStart, activeEnd);
            if (shouldRemove) {
                activeText = stripTags(activeText);
            } else {
                const cleaned = stripTags(activeText);
                const match = cleaned.match(/^(\s*)(.*?)(\s*)$/s);
                if (match && match[2] !== '') {
                    activeText = `${match[1]}${startTag}${match[2]}${endTag}${match[3]}`;
                } else {
                    activeText = cleaned;
                }
            }
            result.push(activeText);
            newTotalInside += activeText.length;
            if (chunkEnd > selEnd) {
                const suffix = text.substring(selEnd, chunkEnd);
                result.push(suffix);
            }
        }
    });

    const newText = result.join('');
    setSourceText(newText);
    commitToHistory(newText);
    setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(newTotalStart, newTotalStart + newTotalInside);
    }, 0);
  };
  
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const isCtrl = e.ctrlKey || e.metaKey;
      if (isCtrl) {
          switch(e.key.toLowerCase()) {
              case 'z': e.preventDefault(); if (e.shiftKey) handleRedo(); else handleUndo(); break;
              case 'y': e.preventDefault(); handleRedo(); break;
              case 'b': e.preventDefault(); insertTag('<b>', '</b>'); break;
              case 'i': e.preventDefault(); insertTag('<i>', '</i>'); break;
              case 'u': e.preventDefault(); insertTag('<u>', '</u>'); break;
              case 'h': e.preventDefault(); insertTag('<hi>', '</hi>'); break;
          }
      }
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLTextAreaElement>) => {
      if (activeTool === 'none') return;
      const textarea = e.currentTarget;
      const start = textarea.selectionStart;
      const text = textarea.value;
      const lineStart = text.lastIndexOf('\n', start - 1) + 1;
      let lineEnd = text.indexOf('\n', start);
      if (lineEnd === -1) lineEnd = text.length;
      const lineContent = text.substring(lineStart, lineEnd).trim();
      const contentMatch = lineContent.match(/^\{[\w\s]+:(.+)\}$/);
      const cleanContent = contentMatch ? contentMatch[1].trim() : lineContent;
      let newLineContent = lineContent;
      switch (activeTool) {
          case 'section': newLineContent = `{c: ${cleanContent || 'Verse 1'}}`; break;
          case 'title': newLineContent = `{title: ${cleanContent || 'Song Title'}}`; break;
          case 'artist': newLineContent = `{artist: ${cleanContent || 'Artist Name'}}`; break;
      }
      const newText = text.substring(0, lineStart) + newLineContent + text.substring(lineEnd);
      setSourceText(newText);
      commitToHistory(newText);
  };

  const applyHeaderChanges = () => {
    const lines = sourceText.split('\n');
    const metaDirectives = ['title', 't', 'artist', 'st', 'subtitle', 'key', 'k', 'capo', 'cp', 'tempo', 'tp'];
    const metaRegex = new RegExp(`^\\{\\s*(${metaDirectives.join('|')})\\s*:.*\\}`, 'i');
    const contentLines = lines.filter(line => !metaRegex.test(line.trim()));
    const newHeader = [];
    if (headerForm.title) newHeader.push(`{title: ${headerForm.title}}`);
    if (headerForm.artist) newHeader.push(`{artist: ${headerForm.artist}}`);
    if (headerForm.key) newHeader.push(`{key: ${headerForm.key}}`);
    if (headerForm.capo) newHeader.push(`{capo: ${headerForm.capo}}`);
    if (newHeader.length > 0 && contentLines.length > 0 && contentLines[0].trim() !== '') {
        newHeader.push('');
    }
    const newText = [...newHeader, ...contentLines].join('\n');
    setSourceText(newText);
    commitToHistory(newText);
  };

  const handleFullReset = () => {
    localStorage.clear();
    setSettings(INITIAL_SETTINGS);
    setSourceText(SAMPLE_SONG);
    setHistory([SAMPLE_SONG]);
    setHistoryPtr(0);
    setAnnotations([]);
    setShowResetModal(false);
  };

  const ToolButton = ({ tool, icon, label, colorClass }: { tool: EditorTool, icon: React.ReactNode, label: string, colorClass: string }) => (
      <button 
          onClick={() => setActiveTool(activeTool === tool ? 'none' : tool)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
              activeTool === tool ? `${colorClass} text-white shadow-md ring-2 ring-offset-1 ring-gray-300` : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
          }`}
      >
          {icon}
          <span>{label}</span>
      </button>
  );

  const activeAnnoForEdit = annotations.find(a => a.id === editingAnnotationId);

  const handleColorUpdate = (newColor: string) => {
      if (selectedAnnotationIds.length > 0) {
          setAnnotations(prev => prev.map(a => selectedAnnotationIds.includes(a.id) ? { ...a, style: { ...a.style, color: newColor } } : a));
      } else {
          setAnnotationStyle(s => ({ ...s, color: newColor }));
      }
  };

  const handleThicknessUpdate = (newThickness: number) => {
      if (selectedAnnotationIds.length > 0) {
          setAnnotations(prev => prev.map(a => selectedAnnotationIds.includes(a.id) ? { ...a, style: { ...a.style, strokeWidth: newThickness } } : a));
      } else {
          setAnnotationStyle(s => ({ ...s, strokeWidth: newThickness }));
      }
  };

  const handleFillUpdate = (hex: string, alpha: number) => {
      const { r, g, b } = hexToRgb(hex);
      const rgba = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      if (editingAnnotationId) {
          setAnnotations(prev => prev.map(a => a.id === editingAnnotationId ? { ...a, style: { ...a.style, fillColor: rgba } } : a));
      }
  };

  const firstSelectedAnno = annotations.find(a => selectedAnnotationIds.includes(a.id));

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-800">
      {zipState.active && (
         <div id="zip-render-target" style={{ position: 'absolute', top: 0, left: 0, opacity: 0, pointerEvents: 'none', zIndex: -100 }}>
             <Renderer 
                song={parseChordPro(sourceText, batchKeys[zipState.currentKeyIndex])} 
                settings={settings} 
                overrideTranspose={batchKeys[zipState.currentKeyIndex]}
                annotations={annotations}
             />
         </div>
      )}

      {isExportingPdf && (
         <div id="single-export-target" style={{ position: 'absolute', top: 0, left: 0, opacity: 0, pointerEvents: 'none', zIndex: -100 }}>
             <Renderer 
                song={parsedSong} 
                settings={settings} 
                annotations={annotations}
             />
         </div>
      )}

      {showRestoreModal && (
        <div className="fixed inset-0 z-[150] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300">
          <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden border border-white/20 transform animate-in zoom-in-95 slide-in-from-bottom-4 duration-300">
             <div className="p-8 text-center">
                <div className="bg-indigo-50 w-20 h-20 rounded-3xl flex items-center justify-center mx-auto mb-6 rotate-3 shadow-indigo-100 shadow-xl">
                    <History size={40} className="text-indigo-600" />
                </div>
                <h2 className="text-3xl font-black text-slate-900 mb-3 tracking-tight">Restore Session?</h2>
                <p className="text-slate-500 text-sm leading-relaxed mb-8 px-4">
                  We found a saved song from your previous visit. Would you like to restore the <b>song content, transposition, and annotations</b>?
                  <br /><br />
                  <span className="text-indigo-600 font-bold italic">Your layout, font, and color preferences will be kept regardless of your choice.</span>
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                    <button 
                      onClick={handleRejectRestore} 
                      className="flex-1 order-2 sm:order-1 px-6 py-4 rounded-2xl text-sm font-black text-slate-500 hover:bg-slate-50 border border-slate-200 transition-all active:scale-95 flex items-center justify-center gap-2"
                    >
                      <Trash size={16} /> Start Fresh
                    </button>
                    <button 
                      onClick={handleAcceptRestore} 
                      className="flex-1 order-1 sm:order-2 px-6 py-4 rounded-2xl text-sm font-black text-white bg-indigo-600 hover:bg-indigo-700 shadow-xl shadow-indigo-200 transition-all active:scale-95 flex items-center justify-center gap-2"
                    >
                      <RotateCcw size={16} /> Restore Song
                    </button>
                </div>
             </div>
             <div className="bg-slate-50 p-4 border-t border-slate-100 flex items-center justify-center gap-2 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                <Info size={12} /> Auto-save is active
             </div>
          </div>
        </div>
      )}

      {showResetModal && (
        <div className="fixed inset-0 z-[150] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-100 transform animate-in zoom-in-95 duration-200">
            <div className="p-1 border-b border-slate-50 flex justify-end">
              <button onClick={() => setShowResetModal(false)} className="p-2 hover:bg-slate-50 rounded-full text-slate-400 transition-colors"><X size={20} /></button>
            </div>
            <div className="px-8 pb-8 pt-4 text-center">
              <div className="bg-rose-50 w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertTriangle size={40} className="text-rose-500" />
              </div>
              <h2 className="text-2xl font-black text-slate-900 mb-2">Reset Everything?</h2>
              <p className="text-slate-500 text-sm leading-relaxed mb-8">
                This will revert all <b>style settings</b>, <b>transpositions</b>, and <b>song content</b> back to the original sample. This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setShowResetModal(false)} 
                  className="flex-1 px-4 py-3.5 rounded-xl text-sm font-bold text-slate-500 hover:bg-slate-50 border border-slate-200 transition-all active:scale-95"
                >
                  Keep Working
                </button>
                <button 
                  onClick={handleFullReset} 
                  className="flex-1 px-4 py-3.5 rounded-xl text-sm font-black text-white bg-rose-600 hover:bg-rose-700 shadow-lg shadow-rose-100 transition-all active:scale-95 flex items-center justify-center gap-2"
                >
                  <RotateCcw size={16} /> Yes, Reset All
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <header className="bg-white border-b border-slate-200 h-16 flex items-center justify-between px-6 z-50 shadow-sm no-print">
        <div className="flex items-center gap-2">
            <div className="bg-indigo-600 p-2 rounded-lg text-white shadow-lg"><Music size={20} /></div>
            <h1 className="text-xl font-black tracking-tight text-slate-900 hidden sm:block">Chord<span className="text-indigo-600">Show</span></h1>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
            <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest transition-all ${saveStatus === 'saved' ? 'bg-emerald-50 text-emerald-600' : saveStatus === 'saving' ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-50 text-slate-300'}`}>
                {saveStatus === 'saved' ? <Check size={10} /> : saveStatus === 'saving' ? <Loader2 size={10} className="animate-spin" /> : <Save size={10} />}
                {saveStatus === 'saved' ? 'Synced' : saveStatus === 'saving' ? 'Saving' : 'Not Saved'}
            </div>
            <div className="h-6 w-px bg-slate-200 mx-1"></div>
            <button onClick={toggleBatchMode} className={`flex items-center gap-2 px-4 py-2 text-sm font-bold rounded-lg transition-all shadow-sm active:scale-95 ${batchMode ? 'bg-purple-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`} title="View All Keys">
                <Layers size={16} /><span className="hidden sm:inline">{batchMode ? 'Viewing All Keys' : 'Batch Preview'}</span>
            </button>
            <div className="relative" ref={printMenuRef}>
                <button onClick={() => setShowPrintMenu(!showPrintMenu)} className="flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all shadow-lg font-bold active:scale-95">
                    <Printer size={18} /><span className="hidden sm:inline">Export</span><ChevronDown size={14} className="ml-1" />
                </button>
                {showPrintMenu && (
                    <div className="absolute right-0 mt-3 w-72 bg-white rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.2)] border border-slate-100 py-2 z-50 animate-in fade-in slide-in-from-top-1">
                        <div className="px-4 py-2 text-[10px] font-black text-slate-400 uppercase tracking-widest border-b border-slate-50 mb-1">Export Options</div>
                        <button onClick={handlePrintCurrent} className="w-full text-left px-4 py-3 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-4 transition-colors">
                            <div className="bg-slate-100 p-2 rounded-lg text-slate-600"><Printer size={18} /></div>
                            <div><span className="block font-bold text-slate-900">Current Key (PDF)</span><span className="block text-[11px] text-slate-500">Save as PDF</span></div>
                        </button>
                        <button onClick={startZipGeneration} disabled={zipState.active} className="w-full text-left px-4 py-3 text-sm text-slate-700 hover:bg-slate-50 flex items-center gap-4 disabled:opacity-50 transition-colors">
                            <div className="bg-indigo-50 text-indigo-600 p-2 rounded-lg">{zipState.active ? <Loader2 size={18} className="animate-spin" /> : <FileDown size={18} />}</div>
                            <div><span className="block font-bold text-indigo-700">All Keys (ZIP)</span><span className="block text-[11px] text-indigo-500">Includes 12 keys (-5 to +6)</span></div>
                        </button>
                    </div>
                )}
            </div>
        </div>
      </header>
      
      {zipState.active && (
          <div className="absolute inset-0 z-[60] bg-slate-900/60 backdrop-blur-md flex items-center justify-center">
              <div className="bg-white rounded-3xl shadow-2xl p-10 max-w-sm w-full text-center border border-white/20">
                  <div className="relative inline-block mb-6">
                      <div className="absolute inset-0 bg-indigo-200 animate-ping rounded-full opacity-30"></div>
                      <div className="relative bg-indigo-100 p-6 rounded-full">
                          <Loader2 size={48} className="animate-spin text-indigo-600" />
                      </div>
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 mb-2">Building Master Pack</h3>
                  <p className="text-sm text-slate-500 mb-8 font-medium">Processing Key {batchKeys[zipState.currentKeyIndex] > 0 ? '+' : ''}{batchKeys[zipState.currentKeyIndex]} <span className="mx-2 text-slate-300">•</span> {zipState.currentKeyIndex + 1} of 12</p>
                  <div className="w-full bg-slate-100 rounded-full h-4 mb-3 p-1 shadow-inner">
                    <div className="bg-indigo-600 h-full rounded-full transition-all duration-500" style={{ width: `${zipState.progress}%` }}></div>
                  </div>
                  <span className="text-xs font-black text-indigo-600 uppercase tracking-widest">{zipState.progress}% SYNCED</span>
              </div>
          </div>
      )}

      {isExportingPdf && (
          <div className="absolute inset-0 z-[60] bg-slate-900/60 backdrop-blur-md flex items-center justify-center">
              <div className="bg-white rounded-3xl shadow-2xl p-10 max-w-sm w-full text-center border border-white/20">
                  <div className="relative inline-block mb-6">
                      <div className="absolute inset-0 bg-indigo-200 animate-ping rounded-full opacity-30"></div>
                      <div className="relative bg-indigo-100 p-6 rounded-full">
                          <Loader2 size={48} className="animate-spin text-indigo-600" />
                      </div>
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 mb-2">Generating PDF</h3>
                  <p className="text-sm text-slate-500 mb-8 font-medium">Capturing high-resolution output...</p>
              </div>
          </div>
      )}

      <div className="flex flex-1 overflow-hidden relative">
        <aside className={`w-80 bg-white border-r border-slate-200 overflow-y-auto no-print hidden md:flex flex-col shadow-sm ${batchMode ? 'opacity-30 pointer-events-none' : ''}`}>
             <div className="p-6">
                <div className="flex items-center justify-between mb-6">
                    <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] flex items-center gap-2">Song Data</h2>
                    <button onClick={() => setShowResetModal(true)} title="Reset Everything" className="flex items-center gap-1.5 px-2 py-1 bg-rose-50 text-rose-500 hover:bg-rose-100 rounded-md transition-all text-[9px] font-black uppercase tracking-widest border border-rose-100">
                      <RotateCcw size={12} /> Reset All
                    </button>
                </div>
                
                <div className="space-y-4 mb-8">
                    <div className="space-y-3">
                        <div className="relative">
                            <label className="text-[9px] font-black text-slate-400 uppercase mb-1.5 block px-1">Title</label>
                            <input type="text" value={headerForm.title} onChange={(e) => setHeaderForm(f => ({ ...f, title: e.target.value }))} className="w-full text-sm font-bold p-3 bg-slate-50 border border-slate-100 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all" placeholder="Song Title" />
                        </div>
                        <div className="relative">
                            <label className="text-[9px] font-black text-slate-400 uppercase mb-1.5 block px-1">Artist</label>
                            <input type="text" value={headerForm.artist} onChange={(e) => setHeaderForm(f => ({ ...f, artist: e.target.value }))} className="w-full text-sm font-bold p-3 bg-slate-50 border border-slate-100 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all" placeholder="Artist Name" />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-[9px] font-black text-slate-400 uppercase mb-1.5 block px-1">Native Key</label>
                                <input type="text" value={headerForm.key} onChange={(e) => setHeaderForm(f => ({ ...f, key: e.target.value }))} className="w-full text-sm font-bold p-3 bg-slate-50 border border-slate-100 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all" placeholder="G" />
                            </div>
                            <div>
                                <label className="text-[9px] font-black text-slate-400 uppercase mb-1.5 block px-1">Capo</label>
                                <input type="text" value={headerForm.capo} onChange={(e) => setHeaderForm(f => ({ ...f, capo: e.target.value }))} className="w-full text-sm font-bold p-3 bg-slate-50 border border-slate-100 rounded-xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all" placeholder="2" />
                            </div>
                        </div>
                    </div>

                    <button onClick={applyHeaderChanges} className="w-full bg-slate-900 text-white py-3.5 rounded-xl text-sm font-black hover:bg-slate-800 transition-all flex items-center justify-center gap-2 shadow-lg active:scale-95">
                        <Check size={16} /> Sync Metadata
                    </button>
                </div>

                <div className="space-y-6">
                    <div>
                        <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">Transpose</h2>
                        <div className="flex items-center justify-between bg-slate-100 rounded-2xl border border-slate-50 p-2">
                            <button onClick={() => updateSetting('transpose', settings.transpose - 1)} className="p-3 bg-white shadow-sm hover:bg-slate-50 text-slate-600 rounded-xl transition-all active:scale-90"><ArrowDown size={18} /></button>
                            <div className="flex flex-col items-center">
                                <span className="font-black text-2xl text-indigo-600 leading-none">{settings.transpose > 0 ? '+' : ''}{settings.transpose}</span>
                                <span className="text-[8px] uppercase font-black text-slate-400 tracking-widest mt-1">Steps</span>
                            </div>
                            <button onClick={() => updateSetting('transpose', settings.transpose + 1)} className="p-3 bg-white shadow-sm hover:bg-slate-50 text-slate-600 rounded-xl transition-all active:scale-90"><ArrowUp size={18} /></button>
                        </div>
                    </div>

                    <div>
                        <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">Alignment</h2>
                        <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-50">
                            {(['left', 'center', 'right'] as const).map(align => (
                                <button key={align} onClick={() => updateSetting('justification', align)} className={`flex-1 py-3 flex justify-center rounded-xl transition-all ${settings.justification === align ? 'bg-white shadow-md text-indigo-600' : 'text-slate-400 hover:bg-slate-200'}`}>
                                    {align === 'left' ? <AlignLeft size={18} /> : align === 'center' ? <AlignCenter size={18} /> : <AlignRight size={18} />}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="bg-indigo-50/50 p-5 rounded-3xl border border-indigo-100/50 group">
                        <div className="flex justify-between items-center mb-4">
                            <label className="text-[10px] font-black text-indigo-600 uppercase tracking-widest flex items-center gap-2">
                                <BetweenVerticalEnd size={14} /> Section Gap
                            </label>
                            <span className="text-[10px] font-black text-white bg-indigo-600 px-2 py-0.5 rounded-full">{settings.sectionSpacing}pt</span>
                        </div>
                        <input 
                            type="range" 
                            min="0" 
                            max="100" 
                            step="2" 
                            value={settings.sectionSpacing} 
                            onChange={(e) => updateSetting('sectionSpacing', Number(e.target.value))} 
                            className="w-full h-1.5 bg-indigo-200 rounded-full appearance-none cursor-pointer accent-indigo-600" 
                        />
                    </div>

                    <div className="space-y-8 pt-4 border-t border-slate-100">
                        <div>
                            <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2"><Layout size={14}/> Layout & Paper</h2>
                            <div className="space-y-4">
                                <select value={settings.paperSize} onChange={(e) => updateSetting('paperSize', e.target.value as any)} className="w-full text-xs font-bold border-slate-100 bg-slate-50 rounded-xl p-3 border outline-none focus:ring-2 focus:ring-indigo-500">
                                    <option value="letter">Letter (8.5" x 11")</option>
                                    <option value="a4">A4 Standard</option>
                                    <option value="custom">Custom Size</option>
                                </select>
                                {settings.paperSize === 'custom' && (
                                    <div className="grid grid-cols-2 gap-3 animate-in slide-in-from-top-1">
                                        <ScrubbableInput label="Width (in)" value={settings.customPageWidth} onChange={(v) => updateSetting('customPageWidth', v)} step={0.1} min={1} max={50} precision={1} />
                                        <ScrubbableInput label="Height (in)" value={settings.customPageHeight} onChange={(v) => updateSetting('customPageHeight', v)} step={0.1} min={1} max={50} precision={1} />
                                    </div>
                                )}
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-600">Show Chords</span><button onClick={() => updateSetting('showChords', !settings.showChords)} className={`w-10 h-6 rounded-full transition-all relative ${settings.showChords ? 'bg-indigo-600' : 'bg-slate-300'}`}><span className={`absolute top-1 bg-white w-4 h-4 rounded-full transition-all shadow-sm ${settings.showChords ? 'left-5' : 'left-1'}`} /></button></div>
                                    <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-600">Show Capo Info</span><button onClick={() => updateSetting('showCapo', !settings.showCapo)} className={`w-10 h-6 rounded-full transition-all relative ${settings.showCapo ? 'bg-indigo-600' : 'bg-slate-300'}`}><span className={`absolute top-1 bg-white w-4 h-4 rounded-full transition-all shadow-sm ${settings.showCapo ? 'left-5' : 'left-1'}`} /></button></div>
                                    <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-600">Keep Sections Together</span><button onClick={() => updateSetting('preventSectionSplitting', !settings.preventSectionSplitting)} className={`w-10 h-6 rounded-full transition-all relative ${settings.preventSectionSplitting ? 'bg-indigo-600' : 'bg-slate-300'}`}><span className={`absolute top-1 bg-white w-4 h-4 rounded-full transition-all shadow-sm ${settings.preventSectionSplitting ? 'left-5' : 'left-1'}`} /></button></div>
                                    <div className="flex items-center justify-between"><span className="text-xs font-bold text-slate-600">2-Column Layout</span><button onClick={() => updateSetting('twoColumn', !settings.twoColumn)} className={`w-10 h-6 rounded-full transition-all relative ${settings.twoColumn ? 'bg-indigo-600' : 'bg-slate-300'}`}><span className={`absolute top-1 bg-white w-4 h-4 rounded-full transition-all shadow-sm ${settings.twoColumn ? 'left-5' : 'left-1'}`} /></button></div>
                                </div>
                            </div>
                        </div>

                        <div>
                            <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2"><Palette size={14}/> Typography</h2>
                            <div className="space-y-6">
                                <div>
                                    <label className="text-[8px] font-black text-slate-400 uppercase mb-1.5 block">Primary Font (Lyrics)</label>
                                    <select value={settings.fontFamily} onChange={(e) => updateSetting('fontFamily', e.target.value)} className="w-full text-xs font-bold border-slate-100 bg-slate-50 rounded-xl p-3 border outline-none focus:ring-2 focus:ring-indigo-500">
                                        {FONTS.map(f => <option key={f.value} value={f.value}>{f.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[8px] font-black text-slate-400 uppercase mb-1.5 block">Heading Font</label>
                                    <select value={settings.headingFontFamily} onChange={(e) => updateSetting('headingFontFamily', e.target.value)} className="w-full text-xs font-bold border-slate-100 bg-slate-50 rounded-xl p-3 border outline-none focus:ring-2 focus:ring-indigo-500">
                                        {FONTS.map(f => <option key={f.value} value={f.value}>{f.name}</option>)}
                                    </select>
                                    <div className="flex mt-2 bg-slate-50 p-1 rounded-lg">
                                        {(['normal', 'bold'] as const).map(w => (
                                            <button key={w} onClick={() => updateSetting('headingWeight', w)} className={`flex-1 py-1 text-[9px] font-black uppercase rounded transition-all ${settings.headingWeight === w ? 'bg-white shadow-sm text-indigo-600' : 'text-slate-400'}`}>{w}</button>
                                        ))}
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <ScrubbableInput label="Lyrics (pt)" value={settings.fontSize} onChange={(v) => updateSetting('fontSize', v)} step={1} min={4} max={72} />
                                    <ScrubbableInput label="Sections (pt)" value={settings.sectionFontSize} onChange={(v) => updateSetting('sectionFontSize', v)} step={1} min={4} max={72} />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <ScrubbableInput label="Headings (pt)" value={settings.headingFontSize} onChange={(v) => updateSetting('headingFontSize', v)} step={1} min={4} max={72} />
                                    <ScrubbableInput label="Line Height" value={settings.lineHeight} onChange={(v) => updateSetting('lineHeight', v)} step={0.1} min={0.5} max={5} precision={1} />
                                </div>
                                <div className="space-y-3 pt-4 border-t border-slate-50">
                                    <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-100"><span className="text-xs font-bold text-slate-600">Chords</span><input type="color" className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer" value={settings.chordColor} onChange={(e) => updateSetting('chordColor', e.target.value)} /></div>
                                    <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-100"><span className="text-xs font-bold text-slate-600">Lyrics</span><input type="color" className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer" value={settings.lyricColor} onChange={(e) => updateSetting('lyricColor', e.target.value)} /></div>
                                    <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-100"><span className="text-xs font-bold text-slate-600">Comments</span><input type="color" className="w-8 h-8 rounded-lg border-0 bg-transparent cursor-pointer" value={settings.commentColor} onChange={(e) => updateSetting('commentColor', e.target.value)} /></div>
                                </div>
                            </div>
                        </div>

                        <div>
                            <h2 className="text-[10px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4 flex items-center gap-2">Margins (inches)</h2>
                            <div className="grid grid-cols-2 gap-4">
                                 <ScrubbableInput label="Top" value={settings.margins.top} onChange={(v) => updateMargin('top', v)} step={0.05} min={0} max={5} precision={2} />
                                 <ScrubbableInput label="Bottom" value={settings.margins.bottom} onChange={(v) => updateMargin('bottom', v)} step={0.05} min={0} max={5} precision={2} />
                                 <ScrubbableInput label="Left" value={settings.margins.left} onChange={(v) => updateMargin('left', v)} step={0.05} min={0} max={5} precision={2} />
                                 <ScrubbableInput label="Right" value={settings.margins.right} onChange={(v) => updateMargin('right', v)} step={0.05} min={0} max={5} precision={2} />
                            </div>
                        </div>
                    </div>
                </div>
                <div className="h-20"></div>
             </div>
        </aside>

        <main className="flex-1 flex flex-col md:flex-row bg-slate-100 overflow-hidden">
            <div className="md:hidden flex border-b border-slate-200 bg-white no-print">
                <button onClick={() => setActiveTab('editor')} className={`flex-1 py-4 text-[10px] font-black uppercase tracking-widest ${activeTab === 'editor' ? 'text-indigo-600 border-b-2 border-indigo-600 bg-indigo-50/20' : 'text-slate-400'}`}>Sheet Editor</button>
                <button onClick={() => setActiveTab('preview')} className={`flex-1 py-4 text-[10px] font-black uppercase tracking-widest ${activeTab === 'preview' ? 'text-indigo-600 border-b-2 border-indigo-600 bg-indigo-50/20' : 'text-slate-400'}`}>Print Preview</button>
            </div>

            <div className={`flex-1 flex flex-col h-full bg-white md:border-r border-slate-200 no-print ${activeTab === 'preview' ? 'hidden md:flex' : 'flex'}`}>
                <div className="p-3 bg-white border-b border-slate-200 flex flex-col gap-3">
                    <div className="flex justify-between items-center px-3 py-1">
                        <div className="flex items-center gap-3">
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">ChordPro Source</span>
                            <button onClick={() => setShowHelp(!showHelp)} className={`transition-all p-1.5 rounded-lg ${showHelp ? 'bg-indigo-100 text-indigo-600 shadow-inner' : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-50'}`}><HelpCircle size={16} /></button>
                            <div className="h-5 w-px bg-slate-100 mx-1"></div>
                            <button onClick={handleUndo} disabled={historyPtr <= 0} className="p-2 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-50 disabled:opacity-30 transition-all active:scale-90" title="Undo (Ctrl+Z)"><Undo size={18} /></button>
                            <button onClick={handleRedo} disabled={historyPtr >= history.length - 1} className="p-2 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-50 disabled:opacity-30 transition-all active:scale-90" title="Redo (Ctrl+Y)"><Redo size={18} /></button>
                        </div>
                        <a href="https://www.chordpro.org/chordpro/chordpro-directives/" target="_blank" rel="noreferrer" className="text-[10px] font-black text-indigo-500 hover:text-indigo-700 uppercase tracking-widest border border-indigo-50 px-2 py-1 rounded transition-colors">Formatting Guide</a>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap px-3 pb-1">
                        <div className="flex items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-100">
                            <button onClick={() => insertTag('<b>', '</b>')} className="p-2.5 hover:bg-white hover:shadow-sm rounded-lg text-slate-700 transition-all" title="Bold (Ctrl+B)"><Bold size={18} /></button>
                            <button onClick={() => insertTag('<i>', '</i>')} className="p-2.5 hover:bg-white hover:shadow-sm rounded-lg text-slate-700 transition-all" title="Italic (Ctrl+I)"><Italic size={18} /></button>
                            <button onClick={() => insertTag('<u>', '</u>')} className="p-2.5 hover:bg-white hover:shadow-sm rounded-lg text-slate-700 transition-all" title="Underline (Ctrl+U)"><Underline size={18} /></button>
                            <div className="w-px h-6 bg-slate-200 mx-1.5"></div>
                            <button onClick={() => insertTag('<hi>', '</hi>')} className="p-2.5 hover:bg-white hover:shadow-sm rounded-lg text-slate-700 transition-all" title="Highlight (Ctrl+H)"><Highlighter size={18} /></button>
                        </div>
                         <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar ml-auto">
                            <div className="flex items-center gap-1.5 bg-indigo-50 p-1.5 rounded-xl border border-indigo-100">
                                <span className="text-[9px] font-black text-indigo-400 uppercase px-2 hidden lg:block">Insert Tool</span>
                                <ToolButton tool="section" icon={<Hash size={14}/>} label="Section" colorClass="bg-indigo-600" />
                                <ToolButton tool="title" icon={<Type size={14}/>} label="Title" colorClass="bg-indigo-600" />
                                <ToolButton tool="artist" icon={<User size={14}/>} label="Artist" colorClass="bg-indigo-600" />
                            </div>
                        </div>
                    </div>
                </div>
                {showHelp && (
                    <div className="bg-white p-8 text-slate-900 border-b border-slate-200 animate-in slide-in-from-top-4 shadow-xl relative z-10">
                        <div className="flex items-center gap-4 mb-6">
                            <Keyboard size={24} className="text-indigo-600" />
                            <h3 className="font-black uppercase tracking-[0.2em] text-xl">Power Shortcuts</h3>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
                            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                                <h4 className="font-black text-indigo-600 mb-4 border-b border-slate-200 pb-2 flex items-center gap-2 uppercase text-xs tracking-widest"><Type size={14} /> Text Styles</h4>
                                <ul className="space-y-3 text-sm font-medium">
                                    <li className="flex justify-between items-center"><span className="text-slate-600">Bold Selection</span> <code className="bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-indigo-600 shadow-sm">Ctrl+B</code></li>
                                    <li className="flex justify-between items-center"><span className="text-slate-600">Italicize</span> <code className="bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-indigo-600 shadow-sm">Ctrl+I</code></li>
                                    <li className="flex justify-between items-center"><span className="text-slate-600">Underline</span> <code className="bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-indigo-600 shadow-sm">Ctrl+U</code></li>
                                    <li className="flex justify-between items-center"><span className="text-slate-600">Highlight</span> <code className="bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-indigo-600 shadow-sm">Ctrl+H</code></li>
                                </ul>
                            </div>
                            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-100">
                                <h4 className="font-black text-indigo-600 mb-4 border-b border-slate-200 pb-2 flex items-center gap-2 uppercase text-xs tracking-widest"><Maximize2 size={14} /> Visual Control</h4>
                                <ul className="space-y-3 text-sm font-medium">
                                    <li className="flex justify-between items-center"><span className="text-slate-600">Zoom In View</span> <code className="bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-indigo-600 shadow-sm">Ctrl +</code></li>
                                    <li className="flex justify-between items-center"><span className="text-slate-600">Zoom Out</span> <code className="bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-indigo-600 shadow-sm">Ctrl -</code></li>
                                    <li className="flex justify-between items-center"><span className="text-slate-600">Reset View (100%)</span> <code className="bg-white border border-slate-200 px-2.5 py-1.5 rounded-lg text-[10px] font-black text-indigo-600 shadow-sm">Ctrl 0</code></li>
                                </ul>
                            </div>
                        </div>
                        <div className="mt-8 pt-6 border-t border-slate-100 flex items-start gap-4 text-xs text-slate-500 italic">
                             <Info size={16} className="text-indigo-600 shrink-0" />
                             <p>Use [Chord] within text lines. Directives like {'{title: Name}'} control the sheet headers. Changes are saved automatically to your browser.</p>
                        </div>
                    </div>
                )}
                <textarea 
                    ref={textareaRef} 
                    onKeyDown={handleEditorKeyDown} 
                    onClick={handleEditorClick} 
                    className={`flex-1 p-8 font-mono text-[13px] leading-loose resize-none focus:outline-none focus:ring-0 w-full transition-all border-0 ${activeTool !== 'none' ? 'cursor-cell bg-indigo-50/20' : 'bg-white'}`} 
                    value={sourceText} 
                    onChange={handleTextChange} 
                    placeholder="{title: My Song}
{artist: Artist}

{c: Verse 1}
[G]This is how you [C]write a [G]song...
" 
                    spellCheck={false} 
                />
            </div>

            <div 
                className={`flex-1 relative overflow-hidden shadow-inner ${activeTab === 'editor' ? 'hidden md:flex' : 'flex'}`}
                style={{
                    backgroundColor: '#F3F4F6',
                    backgroundImage: 'linear-gradient(#E5E7EB 1px, transparent 1px), linear-gradient(90deg, #E5E7EB 1px, transparent 1px)',
                    backgroundSize: '20px 20px'
                }}
            >
                {/* Annotation Toolbar */}
                {!batchMode && (
                <div className="absolute top-8 left-1/2 -translate-x-1/2 z-50 no-print flex flex-col items-center gap-2">
                    <div className="bg-white/95 backdrop-blur shadow-2xl rounded-2xl p-1.5 border border-slate-200 flex items-center gap-1.5">
                        <button 
                          onClick={() => { setIsAnnotationMode(!isAnnotationMode); setActiveAnnotationType(null); setSelectedAnnotationIds([]); }} 
                          className={`w-11 h-11 flex items-center justify-center rounded-xl transition-all ${isAnnotationMode ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 hover:bg-slate-50'}`}
                          title={isAnnotationMode ? "Exit Markup Mode" : "Open Markup Tools"}
                        >
                            {isAnnotationMode ? <Check size={20} /> : <Wand2 size={20} />}
                        </button>
                        {isAnnotationMode && (
                            <>
                                <div className="w-px h-6 bg-slate-100 mx-1"></div>
                                <button onClick={() => setActiveAnnotationType(null)} className={`p-2.5 rounded-xl transition-all ${activeAnnotationType === null ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-50'}`} title="Pointer Tool"><MousePointer2 size={20} /></button>
                                <button onClick={() => setActiveAnnotationType('draw')} className={`p-2.5 rounded-xl transition-all ${activeAnnotationType === 'draw' ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-50'}`} title="Pencil Tool"><Pencil size={20} /></button>
                                <button onClick={() => setActiveAnnotationType('text')} className={`p-2.5 rounded-xl transition-all ${activeAnnotationType === 'text' ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-50'}`} title="ChordPro Textbox"><TextIcon size={20} /></button>
                                <button onClick={() => setActiveAnnotationType('rect')} className={`p-2.5 rounded-xl transition-all ${activeAnnotationType === 'rect' ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-50'}`} title="Square Tool"><Square size={20} /></button>
                                <div className="w-px h-6 bg-slate-100 mx-1"></div>
                                <div className="flex items-center gap-2 px-2">
                                    <input 
                                        type="color" 
                                        value={firstSelectedAnno ? (getFillInfo(firstSelectedAnno.style.color).hex || annotationStyle.color) : annotationStyle.color} 
                                        onChange={(e) => handleColorUpdate(e.target.value)} 
                                        className="w-6 h-6 rounded-full border-0 bg-transparent cursor-pointer" 
                                        title="Color" 
                                    />
                                    <input 
                                        type="range" 
                                        min="1" 
                                        max="10" 
                                        value={firstSelectedAnno ? (firstSelectedAnno.style.strokeWidth || annotationStyle.strokeWidth) : annotationStyle.strokeWidth} 
                                        onChange={(e) => handleThicknessUpdate(Number(e.target.value))} 
                                        className="w-16 accent-indigo-600" 
                                        title="Thickness" 
                                    />
                                </div>
                                <div className="w-px h-6 bg-slate-100 mx-1"></div>
                                <button 
                                    onClick={() => selectedAnnotationIds.length > 0 && handleAnnotationDelete(selectedAnnotationIds)} 
                                    disabled={selectedAnnotationIds.length === 0}
                                    className={`p-2.5 rounded-xl transition-all ${selectedAnnotationIds.length > 0 ? 'text-rose-500 hover:bg-rose-50' : 'text-slate-300 opacity-50 cursor-not-allowed'}`} 
                                    title="Delete Selected"
                                >
                                    <Trash2 size={20} />
                                </button>
                                <button 
                                    onClick={() => { setAnnotations([]); setSelectedAnnotationIds([]); }} 
                                    className="p-2.5 rounded-xl text-slate-500 hover:bg-slate-100" 
                                    title="Clear All"
                                >
                                    <RotateCcw size={20} />
                                </button>
                            </>
                        )}
                    </div>
                </div>
                )}

                {activeAnnoForEdit && (
                    <div className="fixed inset-0 z-[110] bg-slate-900/40 flex items-center justify-center p-4 no-print" onMouseDown={(e) => e.stopPropagation()}>
                        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-100 animate-in zoom-in-95">
                            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                                <h3 className="font-black text-xs uppercase tracking-widest text-slate-400">Edit Content</h3>
                                <button onClick={() => setEditingAnnotationId(null)} className="p-2 hover:bg-slate-50 rounded-full text-indigo-600"><Check size={20} /></button>
                            </div>
                            <div className="p-6 space-y-4">
                                <textarea 
                                    className="w-full h-40 font-mono text-sm p-4 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none resize-none"
                                    value={activeAnnoForEdit.content}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setAnnotations(prev => prev.map(a => a.id === editingAnnotationId ? { ...a, content: val } : a));
                                    }}
                                    placeholder="Enter text..."
                                    autoFocus
                                />
                                <div className="grid grid-cols-3 gap-4">
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-slate-400 mb-2 block">Alignment</label>
                                        <div className="flex bg-slate-50 p-1 rounded-xl">
                                            {(['left', 'center', 'right'] as const).map(a => (
                                                <button key={a} onClick={() => {
                                                    setAnnotations(prev => prev.map(ann => ann.id === editingAnnotationId ? { ...ann, style: { ...ann.style, textAlign: a } } : ann));
                                                }} className={`flex-1 py-1.5 flex justify-center rounded-lg ${activeAnnoForEdit.style.textAlign === a ? 'bg-white shadow text-indigo-600' : 'text-slate-400'}`}>
                                                    {a === 'left' ? <AlignLeft size={16} /> : a === 'center' ? <AlignCenter size={16} /> : <AlignRight size={16} />}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-slate-400 mb-2 block">Size</label>
                                        <input type="number" value={activeAnnoForEdit.style.fontSize} onChange={(e) => {
                                            const v = Number(e.target.value);
                                            setAnnotations(prev => prev.map(ann => ann.id === editingAnnotationId ? { ...ann, style: { ...ann.style, fontSize: v } } : ann));
                                        }} className="w-full p-2 bg-slate-50 border border-slate-200 rounded-xl text-sm" />
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-black uppercase text-slate-400 mb-2 block">Fill Color & Opacity</label>
                                        <div className="flex items-center gap-2">
                                            <input 
                                                type="color" 
                                                value={getFillInfo(activeAnnoForEdit.style.fillColor).hex} 
                                                onChange={(e) => handleFillUpdate(e.target.value, getFillInfo(activeAnnoForEdit.style.fillColor).alpha)} 
                                                className="w-12 h-9 p-1 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer" 
                                            />
                                            <input 
                                                type="range" 
                                                min="0" 
                                                max="1" 
                                                step="0.01" 
                                                value={getFillInfo(activeAnnoForEdit.style.fillColor).alpha} 
                                                onChange={(e) => handleFillUpdate(getFillInfo(activeAnnoForEdit.style.fillColor).hex, parseFloat(e.target.value))}
                                                className="flex-1 accent-indigo-600"
                                            />
                                            <span className="text-[10px] font-mono w-8 text-right">{Math.round(getFillInfo(activeAnnoForEdit.style.fillColor).alpha * 100)}%</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                <div 
                  ref={previewContainerRef}
                  className="absolute inset-0 overflow-hidden flex items-start justify-center"
                  onMouseDown={handlePanMouseDown}
                  onMouseMove={handlePageMouseMove}
                  onMouseUp={handlePageMouseUp}
                  onContextMenu={handlePageContextMenu}
                >
                    <div 
                        id="preview-content"
                        className={`p-4 md:p-16 origin-top ${isAnnotationMode ? 'select-none' : ''}`} 
                        style={{ 
                            zoom: zoomLevel, 
                            transform: `translate(${pan.x}px, ${pan.y}px)`,
                            width: '100%', 
                            display: 'flex', 
                            justifyContent: 'center' 
                        } as any}
                    >
                        {batchMode ? (
                            <div className="flex flex-col gap-16 w-full items-center pb-48">
                                <div className="bg-indigo-600 text-white px-8 py-3 rounded-full shadow-2xl sticky top-8 z-10 no-print flex items-center gap-4 backdrop-blur-xl border border-white/30 animate-in fade-in zoom-in">
                                    <Layers size={20} /><span className="font-black text-xs uppercase tracking-[0.2em]">Batch View</span>
                                </div>
                                {batchKeys.map((key) => (
                                    <div key={key} className="page-break w-full flex flex-col items-center gap-6">
                                        <div className="no-print bg-slate-700/80 backdrop-blur-sm px-5 py-2 rounded-full text-white font-mono font-black border border-white/10 text-[10px] tracking-widest uppercase">
                                            Key: {key > 0 ? '+' : ''}{key}
                                        </div>
                                        <Renderer 
                                            song={parseChordPro(sourceText, key)} 
                                            settings={settings} 
                                            overrideTranspose={key} 
                                            annotations={annotations} 
                                        />
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="w-full flex justify-center pb-48 relative">
                                <div 
                                    className="w-full relative"
                                    onMouseDown={(e) => {
                                        const target = e.target as HTMLElement;
                                        const page = target.closest('[data-page-index]');
                                        if (page) handlePageMouseDown(e, parseInt(page.getAttribute('data-page-index') || '0'));
                                    }}
                                    onDoubleClick={handlePageDoubleClick}
                                >
                                    <Renderer 
                                        song={parsedSong} 
                                        settings={settings} 
                                        annotations={annotations}
                                        isAnnotationMode={isAnnotationMode}
                                        activeAnnotationType={activeAnnotationType}
                                        selectedAnnotationIds={selectedAnnotationIds}
                                        onAnnotationDelete={handleAnnotationDelete}
                                        marqueeRect={marqueeRect}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                <div className="absolute bottom-8 right-8 z-20 flex flex-col gap-2 bg-white/90 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200 p-1.5 no-print">
                    <button onClick={() => setZoomLevel(z => Math.min(z + 0.1, 2.0))} className="p-3 hover:bg-white hover:shadow-sm rounded-xl text-slate-600 transition-all active:scale-90" title="Zoom In">
                        <Plus size={22} />
                    </button>
                    <div className="flex flex-col items-center py-2 px-1">
                        <span className="text-[10px] font-black text-indigo-600 select-none uppercase tracking-widest">{Math.round(zoomLevel * 100)}%</span>
                    </div>
                    <button onClick={() => setZoomLevel(z => Math.max(z - 0.1, 0.3))} className="p-3 hover:bg-white hover:shadow-sm rounded-xl text-slate-600 transition-all active:scale-90" title="Zoom Out">
                        <Minus size={22} />
                    </button>
                    <div className="h-px w-8 bg-slate-200 mx-auto my-1"></div>
                    <button onClick={() => { setZoomLevel(1); setPan({x:0, y:0}); }} className="p-3 hover:bg-white hover:shadow-sm rounded-xl text-indigo-600 transition-all active:scale-90" title="Reset (100%)">
                        <RefreshCcw size={22} />
                    </button>
                </div>
            </div>
        </main>
      </div>
    </div>
  );
};

export default App;