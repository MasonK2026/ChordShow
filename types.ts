
export enum LineType {
  CHORD_LYRIC = 'CHORD_LYRIC',
  HEADING = 'HEADING',
  COMMENT = 'COMMENT',
  EMPTY = 'EMPTY',
  METADATA = 'METADATA',
  TAB = 'TAB'
}

export interface ChordToken {
  chord: string | null;
  lyric: string;
}

export interface ParsedLine {
  type: LineType;
  content: string | ChordToken[];
  original: string;
}

export interface SongMetadata {
  title: string;
  artist: string;
  key: string;
  tempo: string;
  capo: string;
}

export interface ParsedSong {
  metadata: SongMetadata;
  lines: ParsedLine[];
}

export type AnnotationType = 'draw' | 'text' | 'rect';

export interface Annotation {
  id: string;
  type: AnnotationType;
  pageIndex: number;
  x: number; // 0-100 percentage of page width
  y: number; // 0-100 percentage of page height
  width?: number; // 0-100 percentage
  height?: number; // 0-100 percentage
  content?: string; // ChordPro text for textboxes
  points?: { x: number; y: number }[]; // For freehand
  style: {
    color: string;
    strokeWidth: number;
    fillColor?: string;
    fontSize?: number;
    textAlign?: 'left' | 'center' | 'right';
    opacity?: number;
    borderStyle?: 'solid' | 'dashed' | 'dotted';
  };
}

export interface StyleSettings {
  fontFamily: string;
  fontSize: number;
  sectionFontSize: number;
  headingFontSize: number;
  headingFontFamily: string;
  headingWeight: 'normal' | 'bold' | 'black';
  commentColor: string;
  commentWeight: 'normal' | 'bold';
  chordColor: string;
  lyricColor: string;
  headingColor: string;
  chordSizeRatio: number; // relative to lyrics
  lineHeight: number;
  sectionSpacing: number; // vertical distance between sections in points
  margins: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  paperSize: 'letter' | 'a4' | 'custom';
  customPageWidth: number; // inches
  customPageHeight: number; // inches
  showChords: boolean;
  showCapo: boolean;
  twoColumn: boolean;
  chordWeight: 'normal' | 'bold';
  lyricWeight: 'normal' | 'bold';
  highlightChords: boolean;
  transpose: number;
  preventSectionSplitting: boolean;
  justification: 'left' | 'center' | 'right';
}
