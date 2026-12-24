import './fishCom.css'

// A blue fish that stays in its place: it goes up and down, and its tail and fins move.
// Each part has its own shape here, and its own movement in the css
function FishCom() {
  return (
    <svg className="fish" viewBox="0 0 120 80" aria-hidden="true">
      <g className="fish-all">
        <path className="fish-tail" fill="#1f58b8" d="M36 40C25 36 15 25 3 17c6 14 8 18 8 23s-2 9-8 23c12-8 22-19 33-23z" />
        <path className="fish-top" fill="#1f58b8" d="M50 25c3-12 16-19 33-17-3 5-2 9 3 13z" />
        <path fill="#1f58b8" d="M52 56c0 8-4 14-10 17 11 1 20-5 24-14z" />

        {/* the body, then its light belly */}
        <path fill="#2b6cd4" d="M115 42C104 24 82 15 62 19 48 22 37 31 28 40c9 9 20 18 34 21 20 4 42-3 53-19z" />
        <path fill="#9fc3f7" d="M115 42C104 58 82 65 62 61 49 58 39 50 30 42c24 9 57 11 85 0z" />

        <path className="fish-fin" fill="#1f58b8" d="M80 41c-10-1-20 5-24 15 11 1 21-4 26-12z" />
        <path fill="none" stroke="#1f58b8" strokeWidth="2.5" strokeLinecap="round" d="M88 27c-5 8-5 18 0 27" />

        {/* small black spots on the back */}
        <circle fill="#14171c" cx="49" cy="33" r="2.4" />
        <circle fill="#14171c" cx="59" cy="27" r="2.8" />
        <circle fill="#14171c" cx="62" cy="36" r="2.2" />
        <circle fill="#14171c" cx="71" cy="29" r="2.4" />

        <circle fill="#ffffff" cx="99" cy="35" r="5.6" />
        <circle fill="#14171c" cx="100.5" cy="35" r="3.2" />
      </g>
    </svg>
  )
}

export default FishCom
