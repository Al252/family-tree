import { birdFor, type BirdLook } from "@/lib/birds";

const BODY = "M60 20C87 20 99 45 99 70C99 96 83 110 60 110C37 110 21 96 21 70C21 45 33 20 60 20Z";
const SHADE = "M60 110C37 110 21 96 21 70C21 45 33 20 60 20C43 28 35 48 35 69C35 91 45 105 60 110Z";

/** The whole bird, looking to the right, feet at the bottom of a 120 × 120 box. */
export function Bird({
  name,
  size = 80,
  flip = false,
  plain = false,
  className = "",
}: {
  name: string;
  size?: number | string;
  flip?: boolean;
  /** No hats or glasses: used for people who have died. */
  plain?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      aria-hidden="true"
      className={`bird shrink-0 overflow-visible ${className}`}
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      <BirdShape look={birdFor(name)} plain={plain} />
    </svg>
  );
}

export function BirdShape({ look, plain = false }: { look: BirdLook; plain?: boolean }) {
  const { species: s, body, shade, belly, wing, beak, extra } = look;
  const masked = s === "penguin" || s === "puffin";
  return (
    <>
      <Tail look={look} />
      <g className="bird-legs" stroke={beak === "#3b4252" || beak === "#59616e" ? "#8b7265" : beak} strokeWidth="4.5" strokeLinecap="round" fill="none">
        <path d="M49 106v9M44 116h11M71 106v9M66 116h11" />
      </g>
      <Crest look={look} />
      <path d={BODY} fill={body} />
      <path d={SHADE} fill={shade} opacity=".75" />

      {/* Belly and face markings */}
      {s === "penguin" ? (
        <path d="M66 36C74 30 92 36 92 60C92 90 84 106 64 106C46 106 40 90 42 68C42 48 50 32 66 36Z" fill={belly} />
      ) : s === "puffin" ? (
        <>
          <path d="M68 76C86 76 90 88 82 98C74 108 54 108 46 98C38 88 50 76 68 76Z" fill={belly} />
          <ellipse cx="68" cy="51" rx="26" ry="20" fill={belly} />
        </>
      ) : s === "toucan" ? (
        <path d="M46 48C52 34 88 34 91 52C93 74 80 84 68 84C54 84 40 66 46 48Z" fill={belly} />
      ) : s === "bluetit" ? (
        <>
          <path d="M66 72C88 72 92 86 82 97C73 107 56 107 47 97C38 86 46 72 66 72Z" fill={belly} />
          <ellipse cx="66" cy="52" rx="28" ry="17" fill="#fff" />
          <path d="M37 50h58" stroke={wing} strokeWidth="6" strokeLinecap="round" />
        </>
      ) : (
        <path d="M66 66C88 66 93 82 84 95C75 108 56 108 47 95C38 82 46 66 66 66Z" fill={belly} />
      )}
      {s === "owl" && (
        <g fill="none" stroke={shade} strokeWidth="3" strokeLinecap="round" opacity=".55">
          <path d="M56 80l5 4 5-4M68 80l5 4 5-4M62 91l5 4 5-4" />
        </g>
      )}
      {s === "cardinal" && <path d="M52 52C54 40 90 40 92 54C92 66 82 72 72 72C62 72 52 64 52 52Z" fill="#3a2230" />}

      {/* Eyes */}
      {s === "owl" && (
        <g fill={belly}>
          <circle cx="52" cy="48" r="17" />
          <circle cx="80" cy="48" r="17" />
        </g>
      )}
      <Eye x={54} big={s === "owl"} white={!masked || s === "puffin"} />
      <Eye x={80} big={s === "owl"} white={!masked || s === "puffin"} />
      <g fill="#ff7d7d" opacity=".45">
        <ellipse cx="45" cy="61" rx="6" ry="4" />
        <ellipse cx="89" cy="61" rx="5" ry="4" />
      </g>
      <Beak look={look} />

      {/* Wing */}
      <g className="bird-wing">
        <path d="M27 66C38 58 50 68 49 84C48 96 36 102 26 98C16 92 17 74 27 66Z" fill={wing} />
        <path d="M27 82C32 86 38 87 43 85M26 90C30 93 35 94 39 92" stroke="#fff" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
      {!plain && extra && <ExtraShape look={look} />}
    </>
  );
}

function Eye({ x, big, white }: { x: number; big: boolean; white: boolean }) {
  const r = big ? 11.5 : 9;
  return (
    <g className="bird-eye">
      {white && <circle cx={x} cy="48" r={r} fill="#fff" />}
      <circle cx={x + (white ? 2 : 0)} cy="48.5" r={big ? 7 : white ? 5.6 : 6} fill="#1b2433" />
      <circle cx={x + (white ? 4.2 : 2.2)} cy="46" r="2.1" fill="#fff" />
    </g>
  );
}

function Beak({ look: { species: s, beak } }: { look: BirdLook }) {
  switch (s) {
    case "toucan":
      return (
        <g>
          <path d="M62 58C70 48 106 46 118 62C122 68 120 78 114 80C112 70 96 72 68 70C62 70 59 63 62 58Z" fill={beak} />
          <path d="M64 65C82 61 102 62 116 70" stroke="#c9541a" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M108 53C120 60 121 74 114 80C113 72 108 71 104 71C109 66 110 60 108 53Z" fill="#2b3444" />
        </g>
      );
    case "duck":
      return (
        <g>
          <path d="M56 62C58 55 80 54 88 58C98 60 102 64 98 68C90 74 62 74 57 69C55 67 55 64 56 62Z" fill={beak} />
          <path d="M60 66C72 69 86 69 95 65" stroke="#c9641a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </g>
      );
    case "puffin":
      return (
        <g>
          <path d="M60 58C66 50 84 52 96 66C84 74 68 76 61 71C57 67 57 62 60 58Z" fill={beak} />
          <path d="M68 53C65 60 65 68 69 74M76 55C74 60 74 68 77 73" stroke="#ffd23f" strokeWidth="3.4" fill="none" />
        </g>
      );
    case "hummingbird":
      return <path d="M62 60C70 55 76 57 119 62C80 66 72 70 64 67C60 66 60 62 62 60Z" fill={beak} />;
    case "parrot":
    case "cockatoo":
      return (
        <g>
          <path d="M58 60C60 52 80 52 83 62C85 70 80 78 75 79C76 72 70 72 63 70C59 69 57 64 58 60Z" fill={beak} />
          <path d="M63 58C66 55 72 55 75 57" stroke="#fff" strokeOpacity=".45" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </g>
      );
    default:
      return (
        <g>
          <path d="M59 60C63 54 74 54 80 62C82 65 74 71 67 71C61 71 57 64 59 60Z" fill={beak} />
          <path d="M61 64C67 66 73 65 79 62.5" stroke="#000" strokeOpacity=".28" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      );
  }
}

function Crest({ look: { species: s, body, shade, wing, beak } }: { look: BirdLook }) {
  switch (s) {
    case "owl":
      return (
        <g fill={shade}>
          <path d="M32 40C28 26 30 16 34 11C42 15 50 20 54 26Z" />
          <path d="M88 40C92 26 90 16 86 11C78 15 70 20 66 26Z" />
        </g>
      );
    case "cardinal":
      return <path d="M40 34C40 18 48 6 62 0C62 8 74 14 80 30Z" fill={body} />;
    case "cockatoo":
      return (
        <g fill="#ffd23f">
          <path d="M52 28C40 22 32 12 32 2C44 4 56 12 62 24Z" />
          <path d="M56 26C50 16 50 4 56 -4C64 2 70 14 68 26Z" />
          <path d="M64 26C68 14 76 6 86 4C86 14 80 24 72 30Z" />
        </g>
      );
    case "parrot":
      return (
        <g fill={wing}>
          <path d="M52 26C44 18 42 10 45 4C54 8 62 16 64 24Z" />
          <path d="M60 24C60 14 64 6 71 3C74 12 73 20 70 27Z" />
        </g>
      );
    case "peacock":
      return (
        <g stroke={shade} strokeWidth="2.6" strokeLinecap="round">
          <path d="M56 24L46 6M61 22V2M66 24L76 6" />
          <g fill={beak} stroke="none">
            <circle cx="45" cy="5" r="4.4" />
            <circle cx="61" cy="0" r="4.4" />
            <circle cx="77" cy="5" r="4.4" />
          </g>
        </g>
      );
    case "duck":
    case "robin":
      return <path d="M58 23C54 15 56 9 62 8C60 13 66 13 68 9C71 14 69 20 66 23Z" fill={body} />;
    default:
      return null;
  }
}

function Tail({ look: { species: s, body, shade, wing, beak } }: { look: BirdLook }) {
  if (s === "peacock") {
    const feathers = [-74, -52, -30, -8, 14, 36, 58, 78];
    return (
      <g>
        {feathers.map((a) => (
          <g key={a} transform={`rotate(${a} 60 92)`}>
            <path d="M60 92C46 60 46 30 60 14C74 30 74 60 60 92Z" fill={a % 4 ? "#2fae86" : "#259a76"} />
            <ellipse cx="60" cy="27" rx="7.5" ry="9" fill={beak} />
            <ellipse cx="60" cy="28" rx="4.4" ry="5.4" fill={body} />
          </g>
        ))}
      </g>
    );
  }
  if (s === "parrot")
    return (
      <g>
        <path d="M34 88C16 98 6 112 4 128C20 126 36 116 46 102Z" fill={wing} />
        <path d="M30 92C18 102 14 112 14 124C26 120 38 112 44 102Z" fill={body} />
      </g>
    );
  if (s === "penguin") return <path d="M30 96L14 110L38 108Z" fill={shade} />;
  return (
    <g>
      <path d="M30 78C16 78 5 84 0 94C12 102 28 100 38 94Z" fill={wing} />
      <path d="M28 86C18 88 10 92 6 98C16 104 28 102 38 98Z" fill={shade} />
    </g>
  );
}

function ExtraShape({ look: { species: s, extra, body } }: { look: BirdLook }) {
  const red = body === "#e23d4b" || body === "#ef4f4a" ? "#2f8fd8" : "#e8424f";
  // Birds with a tall crest wear nothing on top of it.
  const crested = s === "owl" || s === "cardinal" || s === "cockatoo" || s === "parrot" || s === "peacock";
  switch (extra) {
    case "glasses":
      return (
        <g fill="none" stroke="#1b2433" strokeWidth="3.2">
          <circle cx="54" cy="48" r="13" />
          <circle cx="80" cy="48" r="13" />
          <path d="M67 46c0-2 0-2 0 0M41 46L30 42" strokeLinecap="round" />
        </g>
      );
    case "scarf":
      return (
        <g>
          <path d="M23 74C40 86 80 88 97 74C99 78 99 83 97 86C80 98 40 97 23 87C21 83 21 78 23 74Z" fill={red} />
          <path d="M72 88L88 86L92 108C86 112 80 112 76 110Z" fill={red} />
          <path d="M75 100L91 97" stroke="#fff" strokeOpacity=".7" strokeWidth="3.5" />
          <path d="M36 82L34 92M54 86L53 95" stroke="#fff" strokeOpacity=".7" strokeWidth="3.5" />
        </g>
      );
    case "bowtie":
      return (
        <g fill={red}>
          <path d="M68 84L50 74C47 80 47 90 50 95ZM68 84L86 74C89 80 89 90 86 95Z" />
          <circle cx="68" cy="84.5" r="5" fill="#fff" />
        </g>
      );
    case "hat":
      return crested ? null : (
        <g transform="rotate(-8 60 20)">
          <path d="M42 24L60 -10L78 24C68 29 52 29 42 24Z" fill={red} />
          <path d="M50 9C56 13 64 13 70 9M46 17C54 22 66 22 74 17" stroke="#fff" strokeWidth="3" fill="none" />
          <circle cx="60" cy="-11" r="5.5" fill="#ffd23f" />
        </g>
      );
    case "flower":
      return (
        <g transform="translate(37 25)">
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-7.5" rx="5" ry="6.5" fill="#fff" stroke="#ff9fc0" strokeWidth="1.5" transform={`rotate(${a})`} />
          ))}
          <circle r="4.5" fill="#ffc52e" />
        </g>
      );
    case "headphones":
      return crested ? null : (
        <g>
          <path d="M27 50C26 8 84 4 92 34" fill="none" stroke="#1b2433" strokeWidth="5" />
          <rect x="20" y="40" width="13" height="23" rx="6.5" fill={red} />
        </g>
      );
    default:
      return null;
  }
}
