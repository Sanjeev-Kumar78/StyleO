import { motion } from "framer-motion";

// The jacket is drawn once for the left half and mirrored for the right, with a
// separate shade per side so the light reads as coming from the upper left.
const MIRROR = "translate(360 0) scale(-1 1)";

const SLEEVE =
  "M104 96 C78 104 62 122 56 152 C46 206 38 284 34 372 C33 384 36 390 44 392 L76 397 C84 398 88 394 89 385 C94 320 100 262 108 214 C114 176 118 130 104 96 Z";
const TORSO =
  "M180 196 L180 404 C176 422 162 436 140 437 L92 434 C82 433 78 427 79 416 C84 370 92 332 94 300 C94 262 84 222 80 184 C78 140 86 108 108 94 C124 85 142 78 150 70 Z";
const LAPEL =
  "M150 70 C136 82 122 100 116 124 L112 150 L134 154 L122 168 C136 214 160 262 182 292 L182 262 C166 214 152 140 156 76 Z";
const POCKET_FLAP = "M92 326 C110 330 132 329 148 325 L149 340 C132 346 110 346 91 342 Z";

interface SuitVisualProps {
  mouseX: number;
  mouseY: number;
}

// Each layer sits at its own depth, so tilting the card gives real parallax.
const Layer = ({ depth, children }: { depth: number; children: React.ReactNode }) => (
  <svg
    viewBox="0 0 360 460"
    className="hp-suit-layer"
    style={{ transform: `translateZ(${depth}px)` }}
    aria-hidden="true"
  >
    {children}
  </svg>
);

const SuitVisual = ({ mouseX, mouseY }: SuitVisualProps) => {
  const rotX = (mouseY - 0.5) * -14;
  const rotY = (mouseX - 0.5) * 24;

  return (
    // Outer div: framer-motion owns the floating y-axis movement only
    <motion.div
      animate={{ y: [0, -12, 0] }}
      transition={{ duration: 4.8, repeat: Infinity, ease: "easeInOut" }}
      className="relative select-none"
    >
      {/* Inner div: CSS transform handles mouse-parallax tilt */}
      <div
        className="hp-jacket-inner hp-suit"
        role="img"
        aria-label="Navy wool suit jacket with shirt and tie on a hanger"
        style={{ transform: `perspective(1000px) rotateX(${rotX}deg) rotateY(${rotY}deg)` }}
      >
        <div className="hp-jacket-glow" />

        {/* Hanger, sleeves and the back of the collar */}
        <Layer depth={-24}>
          <defs>
            <linearGradient id="suitSleeveL" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#111a31" />
              <stop offset="0.35" stopColor="#34456f" />
              <stop offset="0.7" stopColor="#223056" />
              <stop offset="1" stopColor="#0c1224" />
            </linearGradient>
            <linearGradient id="suitSleeveR" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#0d1428" />
              <stop offset="0.4" stopColor="#26355d" />
              <stop offset="0.75" stopColor="#18223f" />
              <stop offset="1" stopColor="#080d1a" />
            </linearGradient>
            <linearGradient id="suitWood" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#b98a58" />
              <stop offset="1" stopColor="#5e3d22" />
            </linearGradient>
            <pattern id="suitWeave" width="4" height="4" patternUnits="userSpaceOnUse">
              <path d="M0 4 L4 0" stroke="#ffffff" strokeOpacity="0.07" strokeWidth="0.8" />
              <path d="M0 0 L4 4" stroke="#000000" strokeOpacity="0.16" strokeWidth="0.6" />
            </pattern>
          </defs>

          <path
            d="M180 62 C180 46 180 42 188 36 C199 27 193 12 181 13 C173 14 169 20 170 27"
            fill="none"
            stroke="#c9ced8"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M94 104 C122 76 152 62 180 60 C208 62 238 76 266 104 L262 112 C234 90 208 78 180 76 C152 78 126 90 98 112 Z"
            fill="url(#suitWood)"
          />
          <path d="M146 70 C158 50 202 50 214 70 L204 92 L156 92 Z" fill="#0c1222" />

          {[false, true].map((mirrored) => (
            <g key={String(mirrored)} transform={mirrored ? MIRROR : undefined}>
              <path d={SLEEVE} fill={mirrored ? "url(#suitSleeveR)" : "url(#suitSleeveL)"} />
              <path d={SLEEVE} fill="url(#suitWeave)" />
              {/* Shirt cuff peeking out, then the sleeve buttons */}
              <path d="M45 392 L75 397 L74 405 L45 401 Z" fill="#dfe5ee" />
              {[366, 374, 382].map((y) => (
                <circle key={y} cx={44 + (382 - y) * 0.12} cy={y} r="2.8" fill="#161b28" stroke="#5a6682" strokeWidth="0.6" />
              ))}
              <path d="M66 190 C74 214 74 236 68 262" className="hp-suit-crease" />
              <path d="M52 262 C62 270 72 272 84 268" className="hp-suit-crease" />
            </g>
          ))}
        </Layer>

        {/* Shirt and tie */}
        <Layer depth={-6}>
          <defs>
            <linearGradient id="suitShirt" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.6" stopColor="#dbe2ed" />
              <stop offset="1" stopColor="#aab4c6" />
            </linearGradient>
            <linearGradient id="suitTie" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#3f0d18" />
              <stop offset="0.45" stopColor="#8e2438" />
              <stop offset="1" stopColor="#4a101d" />
            </linearGradient>
            <pattern id="suitTieStripe" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(-42)">
              <rect width="9" height="2.4" fill="#f4d9a0" fillOpacity="0.32" />
            </pattern>
          </defs>

          <path d="M152 68 L208 68 L214 130 L182 290 L178 290 L146 130 Z" fill="url(#suitShirt)" />
          <path d="M180 92 L180 280" stroke="#9aa5b9" strokeWidth="0.8" />
          {/* Tie blade and knot */}
          <path d="M173 104 L187 104 L195 232 L180 254 L165 232 Z" fill="url(#suitTie)" />
          <path d="M173 104 L187 104 L195 232 L180 254 L165 232 Z" fill="url(#suitTieStripe)" />
          <path d="M169 82 L191 82 L186 105 L174 105 Z" fill="url(#suitTie)" />
          <path d="M180 107 L178 134" stroke="#2a0810" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
          {/* Collar points */}
          <path d="M155 62 L180 82 L164 108 L148 74 Z" fill="url(#suitShirt)" stroke="#aab4c6" strokeWidth="0.8" />
          <path d="M205 62 L180 82 L196 108 L212 74 Z" fill="url(#suitShirt)" stroke="#aab4c6" strokeWidth="0.8" />
        </Layer>

        {/* Jacket front */}
        <Layer depth={10}>
          <defs>
            <radialGradient id="suitChestL" cx="0.62" cy="0.26" r="0.85">
              <stop offset="0" stopColor="#3b4e7e" />
              <stop offset="0.5" stopColor="#233159" />
              <stop offset="1" stopColor="#0f172d" />
            </radialGradient>
            <radialGradient id="suitChestR" cx="0.62" cy="0.3" r="0.85">
              <stop offset="0" stopColor="#2c3b64" />
              <stop offset="0.55" stopColor="#1b2645" />
              <stop offset="1" stopColor="#090f20" />
            </radialGradient>
          </defs>

          {[false, true].map((mirrored) => (
            <g key={String(mirrored)} transform={mirrored ? MIRROR : undefined}>
              <path d={TORSO} fill={mirrored ? "url(#suitChestR)" : "url(#suitChestL)"} />
              <path d={TORSO} fill="url(#suitWeave)" />
              {/* Armhole shadow, waist dart and drape folds */}
              <path d="M108 100 C96 134 92 166 98 196" className="hp-suit-crease hp-suit-crease--deep" />
              <path d="M122 208 C124 246 122 284 118 322" className="hp-suit-crease" />
              <path d="M172 300 C152 312 134 314 116 308" className="hp-suit-crease" />
              <path d="M126 116 C112 150 108 188 112 222" className="hp-suit-fold" />
              {/* Rim light so the dark cloth separates from a dark page */}
              <path d="M150 70 C142 78 124 85 108 94 C86 108 78 140 80 184 C84 222 94 262 94 300" className="hp-suit-rim" />
              <path d="M90 431 C110 434 128 434 140 434 C160 433 173 421 178 406" className="hp-suit-stitch" />
              {/* Flap pocket */}
              <path d={POCKET_FLAP} className="hp-suit-cast" transform="translate(0 4)" />
              <path d={POCKET_FLAP} fill={mirrored ? "#1b2747" : "#26355c"} />
              <path d={POCKET_FLAP} fill="url(#suitWeave)" />
              <path d="M94 340 C110 343 132 342 146 338" className="hp-suit-stitch" />
            </g>
          ))}

          {/* Breast welt pocket with a square in the brand accent */}
          <path d="M108 188 L114 174 L121 184 L129 171 L134 182 L141 176 L142 190 Z" className="hp-suit-square" />
          <path d="M105 188 L144 182 L145 192 L106 199 Z" fill="#2a3962" stroke="#6d7ea8" strokeOpacity="0.35" strokeWidth="0.6" />
        </Layer>

        {/* Lapels, collar and front buttons */}
        <Layer depth={26}>
          <defs>
            <linearGradient id="suitLapelL" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#4a5d90" />
              <stop offset="0.5" stopColor="#27365f" />
              <stop offset="1" stopColor="#121b34" />
            </linearGradient>
            <linearGradient id="suitLapelR" x1="1" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#35466f" />
              <stop offset="0.55" stopColor="#1d294a" />
              <stop offset="1" stopColor="#0d1428" />
            </linearGradient>
            <radialGradient id="suitButton" cx="0.35" cy="0.3" r="0.75">
              <stop offset="0" stopColor="#8a7360" />
              <stop offset="0.45" stopColor="#3a2c22" />
              <stop offset="1" stopColor="#120d09" />
            </radialGradient>
          </defs>

          {[false, true].map((mirrored) => (
            <g key={String(mirrored)} transform={mirrored ? MIRROR : undefined}>
              <path d={LAPEL} className="hp-suit-cast" transform="translate(-3 6)" />
              <path d={LAPEL} fill={mirrored ? "url(#suitLapelR)" : "url(#suitLapelL)"} />
              <path d={LAPEL} fill="url(#suitWeave)" />
              <path d="M148 75 C136 87 125 103 120 125 L117 147 L140 151 L128 168 C142 211 161 251 178 278" className="hp-suit-stitch" />
              <path d="M150 70 C136 82 122 100 116 124 L112 150 L134 154 L122 168 C136 214 160 262 182 292" className="hp-suit-rim" />
            </g>
          ))}

          {[
            [180, 297],
            [180, 341],
          ].map(([x, y]) => (
            <g key={y}>
              <circle cx={x + 1} cy={y + 3} r="8" className="hp-suit-cast" />
              <circle cx={x} cy={y} r="8" fill="url(#suitButton)" />
              <circle cx={x} cy={y} r="5" fill="none" stroke="#000" strokeOpacity="0.35" />
              <circle cx={x - 1.8} cy={y} r="1.1" fill="#0b0806" />
              <circle cx={x + 1.8} cy={y} r="1.1" fill="#0b0806" />
            </g>
          ))}
        </Layer>

        {/* Floating badge */}
        <motion.div
          className="absolute -bottom-3 left-1/2 flex items-center gap-2 px-4 py-1.5 rounded-full hp-jacket-badge"
          style={{ x: "-50%", z: 40 }}
          animate={{ opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 2.8, repeat: Infinity }}
        >
          <span className="hp-jacket-badge-dot" />
          DIGITIZED
        </motion.div>
      </div>
    </motion.div>
  );
};

export default SuitVisual;
