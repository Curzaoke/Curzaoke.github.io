import React from 'react';

interface CurzaokeMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  subtitle?: string;
}

/**
 * Renders the authentic Curzaoke vector crest (Curzaoke.svg) with luminous
 * midnight-cobalt & champagne-gold stage styling paired with Liar Script typography.
 */
export const CurzaokeMark: React.FC<CurzaokeMarkProps> = ({
  size = 'md',
  showTagline = true,
  subtitle,
}) => {
  return (
    <div className={`curzaoke-mark curzaoke-mark-${size}`}>
      <div className="curzaoke-emblem-wrap">
        <div className="curzaoke-emblem-glow" aria-hidden="true" />
        <img src="./curzaoke-pick.png" alt="Curzaoke emblem" className="curzaoke-emblem-svg" />
      </div>
      <div className="curzaoke-wordmark-wrap">
        <div className="curzaoke-script-title">Curzaoke</div>
        {showTagline ? (
          <div className="curzaoke-script-tagline">everybody&apos;s a star</div>
        ) : null}
        {subtitle ? <div className="curzaoke-subtitle">{subtitle}</div> : null}
      </div>
    </div>
  );
};
