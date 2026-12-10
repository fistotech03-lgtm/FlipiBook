import React from 'react';
import { FallingLeaves as FallingLeavesLib } from 'falling-leaves/react';
import ParticlesEffect from './ParticlesEffect';
import { PARTICLE_CONFIGS } from './particleConfigs';
import {
  Balloons,
  Butterflies,
  Birds,
  Jellyfish,
  Clouds,
  Mist,
  Nebula,
  Lightning,
  Disco,
  Matrix,
  BinaryRain,
  Scanlines,
} from './CanvasEffects';

const createParticleEffect = (key) => {
  const Component = () => React.createElement(ParticlesEffect, { options: PARTICLE_CONFIGS[key] });
  Component.displayName = `${key}Animation`;
  return Component;
};

const FallingLeaves = () =>
  React.createElement(
    'div',
    { className: 'absolute inset-0 pointer-events-none overflow-hidden' },
    React.createElement(FallingLeavesLib, {
      count: 40,
      size: [16, 34],
      speed: [1, 2.2],
      wind: [-0.6, 1.2],
      sway: [0.6, 1.6],
      rotationSpeed: [-2, 2],
    })
  );
FallingLeaves.displayName = 'FallingLeavesAnimation';
const Snow = createParticleEffect('Snow');
const Bubbles = createParticleEffect('Bubbles');
const Confetti = createParticleEffect('Confetti');
const Rain = createParticleEffect('Rain');
const Fireflies = createParticleEffect('Fireflies');
const Hearts = createParticleEffect('Hearts');
const TwinklingStars = createParticleEffect('TwinklingStars');
const Petals = createParticleEffect('Petals');
const Orbs = createParticleEffect('Orbs');
const SpaceWarp = createParticleEffect('SpaceWarp');
const PaperPlanes = createParticleEffect('PaperPlanes');
const MusicalNotes = createParticleEffect('MusicalNotes');
const Plankton = createParticleEffect('Plankton');
const FireEmbers = createParticleEffect('FireEmbers');
const Sparkles = createParticleEffect('Sparkles');

export default {
  FallingLeaves,
  Snow,
  Bubbles,
  Confetti,
  Rain,
  Fireflies,
  Matrix,
  Hearts,
  TwinklingStars,
  Petals,
  BinaryRain,
  Balloons,
  Lightning,
  Orbs,
  Scanlines,
  Butterflies,
  Clouds,
  SpaceWarp,
  Jellyfish,
  PaperPlanes,
  MusicalNotes,
  Nebula,
  Birds,
  Plankton,
  FireEmbers,
  Mist,
  Disco,
  Sparkles,
};
