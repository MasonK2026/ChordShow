
import { ParsedSong, ParsedLine, LineType, ChordToken } from '../types';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Helper to normalize note for transposition
const getNoteIndex = (note: string): number => {
  const sharpIndex = NOTES.indexOf(note);
  if (sharpIndex !== -1) return sharpIndex;
  return FLAT_NOTES.indexOf(note);
};

export const transposeChord = (chord: string, semitones: number): string => {
  if (!chord || semitones === 0) return chord;
  
  const parts = chord.split('/');
  const usesFlats = chord.includes('b');
  
  const transposedParts = parts.map(part => {
    // Regex to match root note and extension (e.g., "Cm7" -> "C", "m7")
    const match = part.match(/^([A-G][#b]?)(.*)$/);
    if (!match) return part;
    
    const [_, note, extension] = match;
    const index = getNoteIndex(note);
    if (index === -1) return part; // Unknown note
    
    let newIndex = (index + semitones) % 12;
    if (newIndex < 0) newIndex += 12;
    
    // Simple heuristic: if input used flats, prefer flats for common sharp/flat crossover points
    const flatPreferredIndices = [1, 3, 6, 8, 10]; // C#/Db, D#/Eb, F#/Gb, G#/Ab, A#/Bb
    if (usesFlats && flatPreferredIndices.includes(newIndex)) {
        return FLAT_NOTES[newIndex] + extension;
    }
    
    return NOTES[newIndex] + extension;
  });

  return transposedParts.join('/');
};

export const parseChordPro = (text: string, transposeAmount: number = 0): ParsedSong => {
  const lines = text.split('\n');
  const parsedLines: ParsedLine[] = [];
  const metadata = {
    title: '',
    artist: '',
    key: '',
    tempo: '',
    capo: '',
  };

  lines.forEach(line => {
    const trimmed = line.trim();
    
    // Directives
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const content = trimmed.slice(1, -1);
      const colonIndex = content.indexOf(':');
      
      if (colonIndex !== -1) {
        const key = content.substring(0, colonIndex).toLowerCase().trim();
        const val = content.substring(colonIndex + 1).trim();

        if (key === 'title' || key === 't') metadata.title = val;
        else if (key === 'artist' || key === 'subtitle' || key === 'st') metadata.artist = val;
        else if (key === 'key' || key === 'k') metadata.key = val;
        else if (key === 'tempo') metadata.tempo = val;
        else if (key === 'capo' || key === 'cp') metadata.capo = val;
        else if (key === 'c' || key === 'comment') {
          parsedLines.push({ type: LineType.COMMENT, content: val, original: line });
        }
      } else {
        // Directives without values (e.g., {soc}, {eoc})
        if (content === 'soc' || content === 'start_of_chorus') {
           parsedLines.push({ type: LineType.HEADING, content: 'Chorus', original: line });
        } else if (content === 'eoc' || content === 'end_of_chorus') {
           parsedLines.push({ type: LineType.EMPTY, content: '', original: line });
        }
      }
      return;
    }

    // Headlines
    if (trimmed.startsWith('#')) {
       parsedLines.push({ type: LineType.HEADING, content: trimmed.replace(/^#+\s*/, ''), original: line });
       return;
    }

    // Empty Lines
    if (trimmed === '') {
      parsedLines.push({ type: LineType.EMPTY, content: '', original: line });
      return;
    }

    // Lyrics with Chords
    if (line.includes('[')) {
      const tokens: ChordToken[] = [];
      const regex = /\[([^\]]*)\]([^\[]*)/g;
      
      let lastIndex = 0;
      let match;

      // Handle text before the first chord
      const firstBracket = line.indexOf('[');
      if (firstBracket > 0) {
        tokens.push({ chord: null, lyric: line.substring(0, firstBracket) });
      }

      while ((match = regex.exec(line)) !== null) {
        let chord = match[1];
        const lyric = match[2];
        
        if (transposeAmount !== 0) {
            chord = transposeChord(chord, transposeAmount);
        }

        tokens.push({ chord, lyric });
        lastIndex = regex.lastIndex;
      }
      
      parsedLines.push({ type: LineType.CHORD_LYRIC, content: tokens, original: line });
    } else {
      // Just lyrics
      parsedLines.push({ type: LineType.CHORD_LYRIC, content: [{ chord: null, lyric: line }], original: line });
    }
  });

  return { metadata, lines: parsedLines };
};

export const SAMPLE_SONG = `{title: Amazing Grace}
{artist: John Newton}
{key: G}
{capo: 3}

{c: Verse 1}
A[G]mazing grace, how [C]sweet the [G]sound
That [G]saved a wretch like [D]me
I [G]once was lost, but [C]now am [G]found
Was [Em]blind but [D]now I [G]see

{soc}
{c: Chorus}
[G]My chains are gone, I've [C/G]been set [G]free
My [G]God, my Savior has [G/B]ransomed [D]me
And [G]like a flood His [C]mercy [Em]reigns
Un[Am7]ending [D]love, A[G]mazing Grace
{eoc}

{c: Verse 2}
'Twas [G]grace that taught my [C]heart to [G]fear
And [G]grace my fears re[D]lieved
How [G]precious did that [C]grace ap[G]pear
The [Em]hour I [D]first be[G]lieved`;
