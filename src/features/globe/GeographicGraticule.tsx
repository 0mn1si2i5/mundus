import { Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import {
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type MutableRefObject,
} from 'react';
import { Color } from 'three';
import { RESHAPED_METRIC_THEMES } from '../reshaped/metrics';
import { GLOBE_RENDERING } from './rendering';
import { ignoreRaycast } from './sceneUtils';
import type { ReshapedMappingHandle } from './ReshapedLayer';
import { graticuleBatches } from './surfaceLines';

export function GeographicGraticule({
  underWordmarks,
  sunline,
  lightsTheme,
  reshapedMapping,
}: {
  underWordmarks: boolean;
  sunline: boolean;
  lightsTheme: boolean;
  reshapedMapping?: MutableRefObject<ReshapedMappingHandle | null>;
}) {
  const lines = useMemo(
    () => graticuleBatches(sunline ? 1.018 : 1.006),
    [sunline],
  );
  const lineRefs = useRef<(ComponentRef<typeof Line> | null)[]>([]);
  const [color] = useState(() => new Color());
  const [targetColor] = useState(() => new Color());
  useFrame(() => {
    const theme = reshapedMapping?.current?.theme();
    if (!theme) return;
    color
      .set(RESHAPED_METRIC_THEMES[theme.from].graticule)
      .lerp(
        targetColor.set(RESHAPED_METRIC_THEMES[theme.to].graticule),
        theme.t,
      );
    const opacity =
      (theme.from === 'lights' ? 0.28 : GLOBE_RENDERING.graticule.opacity) *
        (1 - theme.t) +
      (theme.to === 'lights' ? 0.28 : GLOBE_RENDERING.graticule.opacity) *
        theme.t;
    for (const line of lineRefs.current)
      if (line) {
        line.material.color.copy(color);
        line.material.opacity = opacity;
      }
  });

  // The grid sits above the land labels. Leave depth intact for the
  // later text pass so a meridian cannot cut through a letter.
  return lines.map((line, index) => (
    <Line
      ref={(value) => {
        lineRefs.current[index] = value;
      }}
      key={line.width}
      segments
      points={line.points}
      color={lightsTheme ? '#718096' : GLOBE_RENDERING.graticule.color}
      lineWidth={line.width}
      transparent
      opacity={
        sunline ? 0.42 : lightsTheme ? 0.28 : GLOBE_RENDERING.graticule.opacity
      }
      raycast={ignoreRaycast}
      depthTest
      depthWrite={!underWordmarks}
      renderOrder={3}
    />
  ));
}
