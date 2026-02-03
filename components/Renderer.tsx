
import React, { useMemo } from 'react';
import { ParsedSong, StyleSettings, LineType, ChordToken, ParsedLine, Annotation } from '../types';
import { transposeChord, parseChordPro } from '../utils/chordPro';

interface RendererProps {
  song: ParsedSong;
  settings: StyleSettings;
  overrideTranspose?: number;
  showMetadata?: boolean;
  annotations?: Annotation[];
  onAnnotationUpdate?: (annotation: Annotation) => void;
  onAnnotationDelete?: (id: string | string[]) => void;
  isAnnotationMode?: boolean;
  activeAnnotationType?: 'draw' | 'text' | 'rect' | null;
  selectedAnnotationIds?: string[];
  marqueeRect?: { x: number, y: number, width: number, height: number, pageIndex: number } | null;
}

const DPI = 96;
const PT_TO_PX = 96 / 72;

const stripTags = (str: string) => str.replace(/<[^>]*>/g, '');

export const RichText: React.FC<{ text: string; baseStyle: React.CSSProperties; settings: StyleSettings }> = ({ text, baseStyle, settings }) => {
    if (!text) return null;
    const parts = text.split(/(<\/?(?:b|i|u|hi)>)/g);
    let isBold = settings.lyricWeight === 'bold';
    let isItalic = false;
    let isUnderline = false;
    let isHighlight = false;

    return (
        <>
            {parts.map((part, i) => {
                if (part === '<b>') { isBold = true; return null; }
                if (part === '</b>') { isBold = settings.lyricWeight === 'bold'; return null; }
                if (part === '<i>') { isItalic = true; return null; }
                if (part === '</i>') { isItalic = false; return null; }
                if (part === '<u>') { isUnderline = true; return null; }
                if (part === '</u>') { isUnderline = false; return null; }
                if (part === '<hi>') { isHighlight = true; return null; }
                if (part === '</hi>') { isHighlight = false; return null; }
                if (part === '' || !part) return null;
                return (
                    <span key={i} style={{
                        fontWeight: isBold ? 700 : 400,
                        fontStyle: isItalic ? 'italic' : 'normal',
                        textDecoration: isUnderline ? 'underline' : 'none',
                        backgroundColor: isHighlight ? '#fef9c3' : 'transparent',
                        padding: isHighlight ? '0.05em 0.15em' : '0',
                        borderRadius: isHighlight ? '2px' : '0',
                        ...baseStyle
                    }}>{part}</span>
                );
            })}
        </>
    );
};

export const ChordLyricLine: React.FC<{ 
    line: ParsedLine; 
    settings: StyleSettings; 
    textAlign?: 'left' | 'center' | 'right';
    fontSizeOverride?: number;
    chordColorOverride?: string;
    lyricColorOverride?: string;
}> = ({ line, settings, textAlign, fontSizeOverride, chordColorOverride, lyricColorOverride }) => {
    if (line.type !== LineType.CHORD_LYRIC) return null;
    const tokens = line.content as ChordToken[];
    const align = textAlign || settings.justification;
    const fontSize = fontSizeOverride || settings.fontSize;
    const spacing = (settings.lineHeight - 1) * fontSize + 'pt';

    return (
        <div className="relative w-full" style={{ marginBottom: spacing, textAlign: align }}>
            <div className={`flex flex-wrap items-end leading-none w-full ${
                align === 'center' ? 'justify-center' : 
                align === 'right' ? 'justify-end' : 'justify-start'
            }`}>
              {tokens.map((token, tIndex) => (
                <div key={tIndex} className="flex flex-col relative">
                  {settings.showChords && token.chord && (
                    <span style={{ 
                            fontSize: `${fontSize * settings.chordSizeRatio}pt`, 
                            color: chordColorOverride || settings.chordColor,
                            fontWeight: settings.chordWeight === 'bold' ? 700 : 500,
                            marginBottom: '1px', 
                            minHeight: '1.2em', 
                            backgroundColor: settings.highlightChords ? '#fffbeb' : 'transparent', borderRadius: '2px',
                            zIndex: 10, position: 'relative',
                            padding: settings.highlightChords ? '0 2px' : '0'
                        }} className="select-none text-left">
                      {token.chord}
                    </span>
                  )}
                  {settings.showChords && !token.chord && <div style={{ minHeight: '1.2em', marginBottom: '1px', fontSize: `${fontSize * settings.chordSizeRatio}pt` }}></div>}
                  <span className="whitespace-pre" style={{ position: 'relative', zIndex: 1, lineHeight: '1.2' }}>
                      <RichText text={token.lyric || ' '} baseStyle={{ fontSize: `${fontSize}pt`, color: lyricColorOverride || settings.lyricColor }} settings={settings} />
                  </span>
                </div>
              ))}
            </div>
          </div>
    );
};

const Renderer: React.FC<RendererProps> = ({ 
    song, 
    settings, 
    overrideTranspose, 
    showMetadata = true,
    annotations = [],
    isAnnotationMode = false,
    selectedAnnotationIds = [],
    marqueeRect = null
}) => {
  const currentTranspose = overrideTranspose !== undefined ? overrideTranspose : settings.transpose;

  const firstContentIdx = useMemo(() => {
    return song.lines.findIndex(l => l.type !== LineType.EMPTY);
  }, [song.lines]);

  const displayedKey = useMemo(() => {
    if (!song.metadata.key || currentTranspose === 0) return song.metadata.key;
    return transposeChord(song.metadata.key, currentTranspose);
  }, [song.metadata.key, currentTranspose]);

  const pageDims = useMemo(() => {
    let widthIn, heightIn;
    if (settings.paperSize === 'custom') {
        widthIn = settings.customPageWidth || 8.5;
        heightIn = settings.customPageHeight || 11;
    } else {
        const isA4 = settings.paperSize === 'a4';
        widthIn = isA4 ? 8.27 : 8.5;
        heightIn = isA4 ? 11.69 : 11.0;
    }
    return {
      widthPx: widthIn * DPI,
      heightPx: heightIn * DPI,
      marginTopPx: settings.margins.top * DPI,
      marginBottomPx: settings.margins.bottom * DPI,
      marginLeftPx: settings.margins.left * DPI,
      marginRightPx: settings.margins.right * DPI,
      widthIn,
      heightIn
    };
  }, [settings.paperSize, settings.margins, settings.customPageWidth, settings.customPageHeight]);

  const measureLine = (line: ParsedLine, lineIndex: number, colWidthPx: number): number => {
    const fontSizePx = settings.fontSize * PT_TO_PX;
    const sectionFontSizePx = settings.sectionFontSize * PT_TO_PX;
    const headingFontSizePx = settings.headingFontSize * PT_TO_PX;
    const sectionSpacingPx = settings.sectionSpacing * PT_TO_PX;
    const SAFETY_BUFFER = 1.5; 

    if (line.type === LineType.EMPTY) {
        if (firstContentIdx === -1 || lineIndex < firstContentIdx) return 0;
        return sectionSpacingPx;
    }
    
    if (line.type === LineType.HEADING) {
        return 16 + 8 + 4 + 2 + (headingFontSizePx * 1.2) + SAFETY_BUFFER;
    }

    if (line.type === LineType.COMMENT) {
        return 16 + 8 + 16 + 2 + sectionFontSizePx + SAFETY_BUFFER;
    }

    if (line.type === LineType.CHORD_LYRIC) {
       const tokens = line.content as ChordToken[];
       const fullText = tokens.map(t => t.lyric).join('');
       const cleanText = stripTags(fullText);
       const charWidth = fontSizePx * (settings.fontFamily.includes('Mono') ? 0.6 : 0.52); 
       const textWidth = cleanText.length * charWidth;
       const linesWrapped = Math.max(1, Math.ceil(textWidth / colWidthPx));
       
       const lyricHeight = fontSizePx * 1.2 * linesWrapped;
       const chordHeight = settings.showChords ? ((fontSizePx * settings.chordSizeRatio * 1.2 * linesWrapped) + 1) : 0;
       const spacing = (settings.lineHeight - 1) * fontSizePx; 
       
       return lyricHeight + chordHeight + Math.max(0, spacing) + SAFETY_BUFFER;
    }
    return 0;
  };

  const measureHeader = (): number => {
    if (!showMetadata) return 0;
    let h = 50; 
    const hasVisibleMetadata = song.metadata.artist || displayedKey || song.metadata.tempo || (settings.showCapo && song.metadata.capo);
    if (hasVisibleMetadata) {
        h += 27;
    }
    h += 20; 
    return h;
  };

  const pages = useMemo(() => {
    const _pages: { columns: { line: ParsedLine; originalIdx: number }[][] }[] = [];
    const contentWidth = pageDims.widthPx - pageDims.marginLeftPx - pageDims.marginRightPx;
    const colGap = 0.5 * DPI;
    const colWidth = settings.twoColumn ? (contentWidth - colGap) / 2 : contentWidth;
    const headerHeight = measureHeader();
    const fullColLimit = pageDims.heightPx - pageDims.marginTopPx - pageDims.marginBottomPx;
    
    let currentPageIdx = 0;
    let currentColIdx = 0;
    let currentY = 0; 

    const startNewPage = () => {
        _pages.push({ columns: [[]] });
        if (settings.twoColumn) _pages[_pages.length - 1].columns.push([]);
    };
    startNewPage();

    const nextColumn = () => {
        if (settings.twoColumn && currentColIdx === 0) {
            currentColIdx = 1;
            currentY = 0;
        } else {
            currentPageIdx++;
            startNewPage();
            currentColIdx = 0;
            currentY = 0;
        }
    };

    const addToCurrent = (line: ParsedLine, originalIdx: number, height: number) => {
       _pages[currentPageIdx].columns[currentColIdx].push({ line, originalIdx });
       currentY += height;
    };

    const sections: { lines: ParsedLine[]; startIdx: number }[] = [];
    let currentGroup: ParsedLine[] = [];
    let groupStartIdx = 0;

    song.lines.forEach((line, idx) => {
        if (line.type === LineType.EMPTY) {
             if (currentGroup.length > 0) sections.push({ lines: currentGroup, startIdx: groupStartIdx });
             currentGroup = [];
             sections.push({ lines: [line], startIdx: idx }); 
        } else {
            if (currentGroup.length === 0) groupStartIdx = idx;
            currentGroup.push(line);
        }
    });
    if (currentGroup.length > 0) sections.push({ lines: currentGroup, startIdx: groupStartIdx });

    sections.forEach(section => {
        let sectionHeight = 0;
        const lineHeights = section.lines.map((l, i) => {
            const h = measureLine(l, section.startIdx + i, colWidth);
            sectionHeight += h;
            return h;
        });

        const limit = (currentPageIdx === 0 && currentColIdx === 0) ? fullColLimit - headerHeight : fullColLimit;
        const remaining = limit - currentY;
        const isSpacer = section.lines.length === 1 && section.lines[0].type === LineType.EMPTY;

        if (settings.preventSectionSplitting && !isSpacer && sectionHeight > (remaining + 5)) {
            if (sectionHeight <= fullColLimit) nextColumn();
        }

        section.lines.forEach((line, i) => {
            const lh = lineHeights[i];
            const currentLimit = (currentPageIdx === 0 && currentColIdx === 0) ? fullColLimit - headerHeight : fullColLimit;
            if (currentY + lh > (currentLimit + 1) && lh > 0) nextColumn();
            if (lh > 0 || line.type !== LineType.EMPTY) addToCurrent(line, section.startIdx + i, lh);
        });
    });
    return _pages;
  }, [song, settings, pageDims, showMetadata, currentTranspose, firstContentIdx, displayedKey]);

  const renderLineContent = (line: ParsedLine, lineIdx: number, keyIdx: number) => {
      const textAlign = settings.justification;

      if (line.type === LineType.HEADING) {
        return (
          <div key={keyIdx} className="mb-2 mt-4 pb-1 border-b-2 border-slate-100" style={{ textAlign }}>
            <h3 style={{ 
              fontSize: `${settings.headingFontSize}pt`, 
              color: settings.headingColor, 
              fontWeight: settings.headingWeight === 'black' ? 900 : (settings.headingWeight === 'bold' ? 700 : 400), 
              fontFamily: settings.headingFontFamily,
              lineHeight: 1.2 
            }}>
              {line.content as string}
            </h3>
          </div>
        );
      }
      if (line.type === LineType.COMMENT) {
        return (
           <div key={keyIdx} className="mt-4 mb-2" style={{ textAlign }}>
             <span style={{ 
                 fontWeight: settings.commentWeight === 'bold' ? 700 : 500, 
                 color: settings.commentColor, 
                 backgroundColor: '#f8fafc',
                 padding: '8px 14px', borderRadius: '8px', fontSize: `${settings.sectionFontSize}pt`,
                 display: 'inline-block', lineHeight: 1, border: '1px solid #e2e8f0',
                 textAlign: 'center', verticalAlign: 'middle',
                 fontFamily: settings.fontFamily
             }}>{line.content as string}</span>
           </div>
        );
      }
      if (line.type === LineType.EMPTY) {
          const isPreContent = firstContentIdx === -1 || lineIdx < firstContentIdx;
          if (isPreContent) return null;
          return <div key={keyIdx} style={{ height: `${settings.sectionSpacing}pt` }}></div>;
      }
      if (line.type === LineType.CHORD_LYRIC) {
        return <ChordLyricLine key={keyIdx} line={line} settings={settings} textAlign={textAlign} />;
      }
      return null;
  };

  const renderAnnotation = (anno: Annotation) => {
      const isSelected = selectedAnnotationIds.includes(anno.id);
      const baseStyle: React.CSSProperties = {
          position: 'absolute',
          left: `${anno.x}%`,
          top: `${anno.y}%`,
          width: anno.width ? `${anno.width}%` : 'auto',
          height: anno.height ? `${anno.height}%` : 'auto',
          pointerEvents: isAnnotationMode ? 'auto' : 'none',
          zIndex: isSelected ? 50 : 40,
          cursor: isAnnotationMode ? (isSelected ? 'move' : 'pointer') : 'default',
          userSelect: 'none'
      };

      if (anno.type === 'rect') {
          return (
              <div 
                key={anno.id} 
                data-annotation-id={anno.id}
                style={{
                  ...baseStyle,
                  border: `${anno.style.strokeWidth}px ${anno.style.borderStyle || 'solid'} ${anno.style.color}`,
                  backgroundColor: anno.style.fillColor,
                  opacity: anno.style.opacity ?? 1,
                  boxShadow: isSelected ? `0 0 0 2px #6366f1, 0 0 10px rgba(99, 102, 241, 0.2)` : 'none',
                  overflow: 'hidden'
              }}>
                  {isAnnotationMode && isSelected && selectedAnnotationIds.length === 1 && (
                      <div 
                        data-action="resize" 
                        data-id={anno.id}
                        className="absolute -bottom-3 -right-3 w-6 h-6 bg-indigo-600 rounded-full cursor-nwse-resize z-[60] border-2 border-white shadow-xl hover:scale-125 transition-transform"
                      />
                  )}
              </div>
          );
      }

      if (anno.type === 'text') {
          const parsed = parseChordPro(anno.content || '', currentTranspose);
          return (
              <div 
                key={anno.id} 
                data-annotation-id={anno.id}
                className="group"
                style={{
                  ...baseStyle,
                  color: anno.style.color,
                  backgroundColor: anno.style.fillColor === 'transparent' ? 'rgba(255,255,255,0.01)' : anno.style.fillColor,
                  borderRadius: '6px',
                  opacity: anno.style.opacity ?? 1,
                  minWidth: '50px',
                  boxShadow: isSelected ? `0 0 0 2px #6366f1, 0 0 10px rgba(99, 102, 241, 0.2)` : 'none'
              }}>
                  <div style={{ width: '100%', height: '100%', overflow: 'hidden', padding: '6px' }}>
                      {parsed.lines.map((l, idx) => (
                          <ChordLyricLine 
                            key={idx} 
                            line={l} 
                            settings={settings} 
                            textAlign={anno.style.textAlign} 
                            fontSizeOverride={anno.style.fontSize} 
                            chordColorOverride={anno.style.color}
                            lyricColorOverride={anno.style.color}
                          />
                      ))}
                  </div>
                  {isAnnotationMode && isSelected && selectedAnnotationIds.length === 1 && (
                      <div 
                        data-action="resize" 
                        data-id={anno.id}
                        className="absolute -bottom-3 -right-3 w-6 h-6 bg-indigo-600 rounded-full cursor-nwse-resize z-[60] border-2 border-white shadow-xl hover:scale-125 transition-transform"
                      />
                  )}
              </div>
          );
      }

      if (anno.type === 'draw' && anno.points) {
          const pathData = anno.points.map(p => `${p.x},${p.y}`).join(' ');
          return (
              <svg 
                key={anno.id} 
                className="absolute inset-0 w-full h-full pointer-events-none" 
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                style={{ zIndex: isSelected ? 50 : 40 }}
              >
                  <polyline
                      data-annotation-id={anno.id}
                      points={pathData}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={Math.max(10, anno.style.strokeWidth * 2) * (100 / pageDims.widthPx)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ 
                        pointerEvents: isAnnotationMode ? 'stroke' : 'none',
                        cursor: isAnnotationMode ? (isSelected ? 'move' : 'pointer') : 'default'
                      }}
                  />
                  <polyline
                      points={pathData}
                      fill="none"
                      stroke={anno.style.color}
                      strokeWidth={anno.style.strokeWidth * (100 / pageDims.widthPx)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      style={{ 
                        opacity: anno.style.opacity ?? 1, 
                        filter: isSelected ? 'drop-shadow(0 0 2px #6366f1)' : 'none'
                      }}
                  />
              </svg>
          );
      }
      return null;
  };

  const renderHeader = () => (
    <div className="absolute top-0 left-0 w-full" style={{ 
        height: measureHeader() + 'px', 
        paddingTop: pageDims.marginTopPx + 'px',
        paddingLeft: pageDims.marginLeftPx + 'px',
        paddingRight: pageDims.marginRightPx + 'px'
    }}>
        <div className="border-b-2 border-slate-900 pb-3">
            <h1 className="text-4xl font-extrabold tracking-tight leading-none" style={{ fontFamily: settings.fontFamily }}>
                {song.metadata.title || 'Untitled Song'}
            </h1>
            {(song.metadata.artist || displayedKey || song.metadata.tempo || (settings.showCapo && song.metadata.capo)) && (
                <div className="flex justify-between items-end mt-3 text-xs text-slate-600 font-mono uppercase tracking-wider">
                    <div className="flex flex-col gap-0.5">
                        {song.metadata.artist && <p>Artist: <span className="font-bold text-black">{song.metadata.artist}</span></p>}
                        {displayedKey && <p>Key: <span className="font-bold text-black">{displayedKey}</span></p>}
                    </div>
                    <div className="text-right flex flex-col gap-0.5">
                        {song.metadata.tempo && <p>Tempo: <span className="font-bold text-black">{song.metadata.tempo} BPM</span></p>}
                        {(settings.showCapo && song.metadata.capo) && <p>Capo: <span className="font-bold text-black">{song.metadata.capo}</span></p>}
                    </div>
                </div>
            )}
        </div>
    </div>
  );
  
  const printPageStyle = `
    @media print {
        @page {
            size: ${pageDims.widthIn}in ${pageDims.heightIn}in;
            margin: 0;
        }
        .page {
            box-shadow: none !important;
            margin: 0 !important;
        }
    }
  `;

  return (
    <div className="flex flex-col gap-10 items-center w-full">
        <style>{printPageStyle}</style>
        {pages.map((page, pIdx) => (
            <div 
                key={pIdx}
                data-page-index={pIdx}
                className="page bg-white relative paper-shadow print:shadow-none overflow-hidden"
                style={{
                    width: pageDims.widthPx + 'px',
                    height: pageDims.heightPx + 'px',
                    fontFamily: settings.fontFamily,
                    minWidth: pageDims.widthPx + 'px',
                    minHeight: pageDims.heightPx + 'px',
                }}
            >
                {pIdx === 0 && showMetadata && renderHeader()}
                
                <div className="absolute w-full h-full flex" style={{
                    top: 0, left: 0,
                    paddingTop: (pIdx === 0 && showMetadata ? measureHeader() + pageDims.marginTopPx : pageDims.marginTopPx) + 'px',
                    paddingBottom: pageDims.marginBottomPx + 'px',
                    paddingLeft: pageDims.marginLeftPx + 'px',
                    paddingRight: pageDims.marginRightPx + 'px',
                    gap: (settings.twoColumn ? 0.5 * DPI : 0) + 'px'
                }}>
                    {page.columns.map((col, cIdx) => (
                        <div key={cIdx} className="flex-1 flex flex-col h-full overflow-hidden">
                            {col.map((item, iIdx) => renderLineContent(item.line, item.originalIdx, iIdx))}
                        </div>
                    ))}
                </div>

                {/* Annotation Layer */}
                <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 30 }}>
                    {annotations.filter(a => a.pageIndex === pIdx).map(renderAnnotation)}
                </div>

                {/* Marquee Selection Layer (Only visible on active page) */}
                {marqueeRect && marqueeRect.pageIndex === pIdx && (
                    <div className="absolute border-2 border-indigo-500 bg-indigo-500/20 pointer-events-none z-[100]" style={{
                        left: `${marqueeRect.x}%`,
                        top: `${marqueeRect.y}%`,
                        width: `${marqueeRect.width}%`,
                        height: `${marqueeRect.height}%`,
                    }} />
                )}

                <div className="absolute bottom-6 right-8 text-[9px] font-bold text-slate-300 print:text-slate-400 uppercase tracking-widest pointer-events-none">
                    {pIdx + 1} of {pages.length} • PRINTED WITH CHORDSHOW
                </div>
            </div>
        ))}
    </div>
  );
};

export default Renderer;
