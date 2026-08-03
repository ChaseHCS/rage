// Edit this art to taste — it's the first thing visitors see.
const ART = String.raw`
 ██████╗  █████╗  ██████╗ ███████╗
 ██╔══██╗██╔══██╗██╔════╝ ██╔════╝
 ██████╔╝███████║██║  ███╗█████╗
 ██╔══██╗██╔══██║██║   ██║██╔══╝
 ██║  ██║██║  ██║╚██████╔╝███████╗
 ╚═╝  ╚═╝╚═╝  ╚═╝ ╚═════╝ ╚══════╝
`;

const INTRO = "hi, i'm rage — a chatbot that answers as the person behind this site. ask me anything about them.";

export default function AsciiHeader() {
  return (
    <header className="ascii-header">
      <pre className="ascii-art">{ART}</pre>
      <p className="intro">
        <span className="marker">●</span> {INTRO}
      </p>
    </header>
  );
}
