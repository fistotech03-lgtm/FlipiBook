import React, { useId, useMemo } from 'react';
import Particles, { ParticlesProvider } from '@tsparticles/react';
import { loadSlim } from '@tsparticles/slim';

const initSlimEngine = async (engine) => {
  await loadSlim(engine);
};

const ParticlesEffect = ({ options }) => {
  const rawId = useId();
  const id = useMemo(() => `tsp_${rawId.replace(/[^a-zA-Z0-9_-]/g, '_')}`, [rawId]);

  const mergedOptions = useMemo(
    () => ({
      fullScreen: { enable: false },
      detectRetina: true,
      fpsLimit: 60,
      background: { color: { value: 'transparent' } },
      interactivity: {
        events: {
          onHover: { enable: false },
          onClick: { enable: false },
          resize: { enable: true },
        },
      },
      ...options,
    }),
    [options]
  );

  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      <ParticlesProvider init={initSlimEngine}>
        <Particles
          id={id}
          options={mergedOptions}
          className="w-full h-full"
          style={{ width: '100%', height: '100%', display: 'block' }}
        />
      </ParticlesProvider>
    </div>
  );
};

export default React.memo(ParticlesEffect);
