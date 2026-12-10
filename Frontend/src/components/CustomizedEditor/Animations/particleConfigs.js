const svgUri = (svg) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

const HEART_SVGS = ['#f43f5e', '#fb7185', '#ec4899', '#e11d48'].map((fill) => ({
  src: svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${fill}" d="M16 28.5C15.5 28.5 3 20.4 3 11.2 3 6.8 6.4 3.5 10.5 3.5c2.4 0 4.5 1.2 5.5 3 1-1.8 3.1-3 5.5-3 4.1 0 7.5 3.3 7.5 7.7 0 9.2-12.5 17.3-13 17.3z"/></svg>`
  ),
  width: 32,
  height: 32,
}));

const PETAL_SVGS = ['#fbcfe8', '#f9a8d4', '#f472b6', '#fce7f3'].map((fill) => ({
  src: svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${fill}" d="M16 2C23 7 27 15 24 23c-2 5-6 7-8 7s-6-2-8-7C5 15 9 7 16 2z"/></svg>`
  ),
  width: 32,
  height: 32,
}));

const LEAF_SVGS = ['#ea580c', '#d97706', '#dc2626', '#ca8a04', '#b45309'].map((fill) => ({
  src: svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${fill}" d="M27 5C17 5 9 11 6 20c-1 3-1 6-1 7 1 0 4 0 7-1 9-3 15-11 15-21z"/><path stroke="#78350f" stroke-width="1.4" stroke-linecap="round" fill="none" d="M6 26L22 10"/></svg>`
  ),
  width: 32,
  height: 32,
}));

const NOTE_SVGS = ['#a855f7', '#6366f1', '#ec4899', '#38bdf8', '#f59e0b'].map((fill) => ({
  src: svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${fill}" d="M12 4v17.2a4.5 4.5 0 1 1-2-3.7V7.6l14-3.1v14.7a4.5 4.5 0 1 1-2-3.7V7.2L12 9.4V4z"/></svg>`
  ),
  width: 32,
  height: 32,
}));

const PLANE_SVGS = ['#ffffff', '#e0f2fe', '#bae6fd'].map((fill) => ({
  src: svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="${fill}" d="M29 4L3 15l9 4 3 9 4-6 6 4L29 4z"/><path fill="#94a3b8" opacity="0.45" d="M12 19l17-15-10 18-4 6-3-9z"/></svg>`
  ),
  width: 32,
  height: 32,
}));

export const PARTICLE_CONFIGS = {
  Snow: {
    particles: {
      number: { value: 95, density: { enable: true, width: 1200, height: 800 } },
      color: { value: '#ffffff' },
      shape: { type: 'circle' },
      opacity: { value: { min: 0.35, max: 0.9 } },
      size: { value: { min: 1.5, max: 5.5 } },
      move: {
        enable: true,
        direction: 'bottom',
        speed: { min: 0.8, max: 2.6 },
        straight: false,
        outModes: { default: 'out' },
        drift: { min: -0.6, max: 0.6 },
      },
      wobble: { enable: true, distance: 12, speed: 6 },
    },
  },

  Rain: {
    particles: {
      number: { value: 140, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#7dd3fc', '#38bdf8', '#bae6fd'] },
      shape: { type: 'square' },
      opacity: { value: { min: 0.25, max: 0.65 } },
      size: { value: { min: 1, max: 2 } },
      rotate: { value: 12 },
      move: {
        enable: true,
        direction: 'bottom',
        angle: { value: 12, offset: 0 },
        speed: { min: 18, max: 28 },
        straight: true,
        outModes: { default: 'out' },
      },
    },
  },

  Confetti: {
    particles: {
      number: { value: 75, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899'] },
      shape: { type: ['square', 'triangle', 'circle'] },
      opacity: { value: { min: 0.75, max: 1 } },
      size: { value: { min: 3.5, max: 6.5 } },
      tilt: {
        enable: true,
        direction: 'random',
        value: { min: 0, max: 360 },
        animation: { enable: true, speed: 35 },
      },
      roll: {
        enable: true,
        darken: { enable: true, value: 25 },
        speed: { min: 15, max: 28 },
      },
      wobble: { enable: true, distance: 18, speed: 12 },
      move: {
        enable: true,
        direction: 'bottom',
        speed: { min: 2.5, max: 5 },
        outModes: { default: 'out' },
      },
    },
  },

  Bubbles: {
    particles: {
      number: { value: 45, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#e0f2fe', '#bae6fd', '#7dd3fc', '#ffffff'] },
      shape: { type: 'circle' },
      opacity: { value: { min: 0.15, max: 0.45 } },
      stroke: { width: 1, color: { value: '#ffffff' } },
      size: { value: { min: 6, max: 24 } },
      move: {
        enable: true,
        direction: 'top',
        speed: { min: 1, max: 2.8 },
        outModes: { default: 'out' },
      },
      wobble: { enable: true, distance: 15, speed: 6 },
    },
  },

  Fireflies: {
    particles: {
      number: { value: 45, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#fde047', '#bef264', '#fef08a'] },
      shape: { type: 'circle' },
      opacity: {
        value: { min: 0.1, max: 0.95 },
        animation: { enable: true, speed: 1.5, sync: false },
      },
      size: {
        value: { min: 2, max: 4.5 },
        animation: { enable: true, speed: 2, sync: false },
      },
      shadow: { enable: true, blur: 12, color: '#fde047' },
      move: {
        enable: true,
        direction: 'none',
        random: true,
        speed: { min: 0.4, max: 1.4 },
        outModes: { default: 'bounce' },
      },
    },
  },

  Sparkles: {
    particles: {
      number: { value: 65, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#fef08a', '#fde047', '#ffffff', '#f9a8d4', '#93c5fd'] },
      shape: { type: 'star', options: { star: { sides: 4 } } },
      opacity: {
        value: { min: 0, max: 1 },
        animation: { enable: true, speed: 2.4, sync: false },
      },
      size: {
        value: { min: 1.5, max: 5 },
        animation: { enable: true, speed: 3, sync: false },
      },
      rotate: {
        value: { min: 0, max: 360 },
        animation: { enable: true, speed: 12, sync: false },
      },
      move: {
        enable: true,
        speed: { min: 0.2, max: 0.8 },
        direction: 'none',
        random: true,
        outModes: { default: 'out' },
      },
    },
  },

  TwinklingStars: {
    particles: {
      number: { value: 110, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#ffffff', '#e0f2fe', '#fef9c3'] },
      shape: { type: 'circle' },
      opacity: {
        value: { min: 0.1, max: 1 },
        animation: { enable: true, speed: 1.8, sync: false },
      },
      size: { value: { min: 0.8, max: 2.6 } },
      move: {
        enable: true,
        speed: 0.15,
        direction: 'none',
        outModes: { default: 'out' },
      },
    },
  },

  Orbs: {
    particles: {
      number: { value: 22, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#818cf8', '#c084fc', '#38bdf8', '#f472b6'] },
      shape: { type: 'circle' },
      opacity: {
        value: { min: 0.12, max: 0.35 },
        animation: { enable: true, speed: 0.6, sync: false },
      },
      size: { value: { min: 20, max: 65 } },
      move: {
        enable: true,
        speed: { min: 0.3, max: 1 },
        direction: 'none',
        random: true,
        outModes: { default: 'bounce' },
      },
    },
  },

  FireEmbers: {
    particles: {
      number: { value: 70, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#fb923c', '#f97316', '#ef4444', '#facc15'] },
      shape: { type: 'circle' },
      opacity: {
        value: { min: 0.15, max: 0.95 },
        animation: { enable: true, speed: 1.6, sync: false },
      },
      size: { value: { min: 1.5, max: 4.5 } },
      shadow: { enable: true, blur: 10, color: '#f97316' },
      move: {
        enable: true,
        direction: 'top',
        speed: { min: 1.5, max: 4 },
        random: true,
        outModes: { default: 'out' },
      },
      wobble: { enable: true, distance: 14, speed: 10 },
    },
  },

  Plankton: {
    particles: {
      number: { value: 65, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#2dd4bf', '#38bdf8', '#5eead4', '#a7f3d0'] },
      shape: { type: 'circle' },
      opacity: {
        value: { min: 0.2, max: 0.85 },
        animation: { enable: true, speed: 1.2, sync: false },
      },
      size: { value: { min: 1.5, max: 4 } },
      shadow: { enable: true, blur: 8, color: '#2dd4bf' },
      move: {
        enable: true,
        direction: 'none',
        random: true,
        speed: { min: 0.3, max: 1.1 },
        outModes: { default: 'out' },
      },
    },
  },

  Hearts: {
    particles: {
      number: { value: 32, density: { enable: true, width: 1200, height: 800 } },
      shape: { type: 'image', options: { image: HEART_SVGS } },
      opacity: { value: { min: 0.45, max: 0.85 } },
      size: { value: { min: 10, max: 22 } },
      rotate: { value: { min: -20, max: 20 } },
      wobble: { enable: true, distance: 15, speed: 8 },
      move: {
        enable: true,
        direction: 'top',
        speed: { min: 1.2, max: 2.8 },
        outModes: { default: 'out' },
      },
    },
  },

  Petals: {
    particles: {
      number: { value: 40, density: { enable: true, width: 1200, height: 800 } },
      shape: { type: 'image', options: { image: PETAL_SVGS } },
      opacity: { value: { min: 0.65, max: 0.95 } },
      size: { value: { min: 8, max: 16 } },
      rotate: {
        value: { min: 0, max: 360 },
        animation: { enable: true, speed: 10, sync: false },
      },
      tilt: {
        enable: true,
        value: { min: 0, max: 360 },
        animation: { enable: true, speed: 18 },
      },
      wobble: { enable: true, distance: 22, speed: 8 },
      move: {
        enable: true,
        direction: 'bottom-right',
        speed: { min: 1.2, max: 2.8 },
        outModes: { default: 'out' },
      },
    },
  },

  FallingLeaves: {
    particles: {
      number: { value: 32, density: { enable: true, width: 1200, height: 800 } },
      shape: { type: 'image', options: { image: LEAF_SVGS } },
      opacity: { value: { min: 0.7, max: 0.95 } },
      size: { value: { min: 12, max: 22 } },
      rotate: {
        value: { min: 0, max: 360 },
        animation: { enable: true, speed: 12, sync: false },
      },
      tilt: {
        enable: true,
        value: { min: 0, max: 360 },
        animation: { enable: true, speed: 15 },
      },
      wobble: { enable: true, distance: 25, speed: 7 },
      move: {
        enable: true,
        direction: 'bottom-right',
        speed: { min: 1.4, max: 3.2 },
        outModes: { default: 'out' },
      },
    },
  },

  MusicalNotes: {
    particles: {
      number: { value: 26, density: { enable: true, width: 1200, height: 800 } },
      shape: { type: 'image', options: { image: NOTE_SVGS } },
      opacity: { value: { min: 0.5, max: 0.9 } },
      size: { value: { min: 11, max: 20 } },
      rotate: { value: { min: -15, max: 15 } },
      wobble: { enable: true, distance: 18, speed: 7 },
      move: {
        enable: true,
        direction: 'top',
        speed: { min: 1.2, max: 2.5 },
        outModes: { default: 'out' },
      },
    },
  },

  PaperPlanes: {
    particles: {
      number: { value: 14, density: { enable: true, width: 1200, height: 800 } },
      shape: { type: 'image', options: { image: PLANE_SVGS } },
      opacity: { value: { min: 0.65, max: 0.95 } },
      size: { value: { min: 14, max: 22 } },
      rotate: { value: 12 },
      wobble: { enable: true, distance: 12, speed: 5 },
      move: {
        enable: true,
        direction: 'top-right',
        speed: { min: 2.5, max: 5 },
        outModes: { default: 'out' },
      },
    },
  },

  SpaceWarp: {
    particles: {
      number: { value: 120, density: { enable: true, width: 1200, height: 800 } },
      color: { value: ['#ffffff', '#93c5fd', '#c4b5fd'] },
      shape: { type: 'circle' },
      opacity: { value: { min: 0.3, max: 1 } },
      size: { value: { min: 1, max: 3.2 } },
      move: {
        enable: true,
        speed: { min: 4, max: 12 },
        direction: 'outside',
        straight: true,
        outModes: { default: 'out' },
      },
    },
  },
};
