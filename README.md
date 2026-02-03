# 🎵 ChordShow

**A professional-grade ChordPro editor, renderer, and printer built for musicians and worship leaders.**

ChordShow is a modern, web-based application that transforms text-based ChordPro files into beautiful, print-ready sheet music. It features real-time previewing, intelligent transposition, advanced styling controls, and AI-powered song generation using Google Gemini.

![React](https://img.shields.io/badge/React-19.0-61DAFB.svg?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178C6.svg?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-3.0-38B2AC.svg?logo=tailwind-css&logoColor=white)

## ✨ Key Features

### 🎸 Powerful Editing & Rendering
*   **Real-time Preview:** See your changes instantly as you type in the split-screen editor.
*   **Smart Transposition:** Instantly transpose songs up or down semitones. Complex chords (e.g., `C/G`, `F#m7`) are handled intelligently.
*   **Batch Key Export:** Need charts for the whole band? Generate and download a ZIP file containing PDF versions of the song in **all 12 keys** (-5 to +6) with one click.
*   **High-Quality PDF Export:** Export vector-quality PDFs using `jsPDF` and `html2canvas`.

### 🎨 Deep Customization
*   **Typography Control:** Choose from professionally curated font pairings (Inter, Montserrat, Roboto Mono, Merriweather, etc.).
*   **Layout Engine:** Support for Letter, A4, and Custom paper sizes. Toggle 2-column layouts, capo charts, and section splitting prevention.
*   **Visual Styles:** Customize chord colors, lyric weights, line heights, and margins to match your personal or band branding.

### ✏️ Annotation Layer
*   **Draw on Music:** Use the annotation toolbar to circle chords, draw arrows, or highlight sections directly on the preview.
*   **Sticky Notes:** Add text boxes for performance notes that stick to specific positions on the page.
*   **Shapes:** Insert rectangles to box out intros or bridges.

### 💾 Smart Persistence
*   **Auto-Save:** Your work is automatically saved to LocalStorage. Never lose a chart again.
*   **Session Restore:** If you close the tab, the app detects your previous session and offers to restore your song, settings, and annotations.
*   **Undo/Redo History:** Robust history management for text edits.

## 🚀 Getting Started

### Prerequisites
*   Node.js (v18 or higher recommended)
*   npm or yarn

### Installation

1.  **Clone the repository**
    ```bash
    git clone https://github.com/MasonK2026/ChordShow.git
    cd ChordShow
    ```

2.  **Install dependencies**
    ```bash
    npm install
    ```

4.  **Start the development server**
    ```bash
    npm start
    ```
    Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

## 🎹 Supported ChordPro Syntax

ChordPro Studio supports standard directives and some extended metadata:

| Syntax | Description |
| :--- | :--- |
| `[G]`, `[Am7]` | Inline chords |
| `{title: Song Name}` | Song Title |
| `{artist: Name}` | Artist Name |
| `{key: G}`, `{capo: 3}` | Key and Capo information |
| `{c: Verse 1}` | Section Comment / Heading |
| `{soc} ... {eoc}` | Start/End of Chorus (adds shading) |
| `# Heading` | Quick Heading shorthand |

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl` + `Z` | Undo |
| `Ctrl` + `Y` | Redo |
| `Ctrl` + `B` | **Bold** selection |
| `Ctrl` + `I` | *Italicize* selection |
| `Ctrl` + `U` | <u>Underline</u> selection |
| `Ctrl` + `H` | <mark>Highlight</mark> selection |
| `Ctrl` + `+` | Zoom In |
| `Ctrl` + `-` | Zoom Out |
| `Ctrl` + `0` | Reset Zoom |

## 🛠️ Tech Stack

*   **Frontend:** React 19, TypeScript
*   **Styling:** Tailwind CSS
*   **Icons:** Lucide React
*   **PDF Generation:** `jspdf`, `html2canvas`
*   **File Handling:** `jszip`, `file-saver`
*   **AI:** `@google/genai`

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1.  Fork the Project
2.  Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3.  Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4.  Push to the Branch (`git push origin feature/AmazingFeature`)
5.  Open a Pull Request

---

*Developed with ❤️ by Mason Kepka*
