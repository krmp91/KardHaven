import { useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { colors } from '../lib/theme';

// A small one-series line chart: thin line, a dot per saved day (so gaps between days
// show), three quiet gridlines, and a readout above that follows your finger.

export type LinePoint = { date: string; value: number };

const HEIGHT = 150;
const PAD_TOP = 10;
const PAD_BOTTOM = 10;
const PAD_X = 8;
// With more points than this, only the last point gets a dot.
const MAX_DOTS = 45;

function dayMs(date: string) {
  return new Date(`${date}T00:00:00Z`).getTime();
}

export function LineChart({
  points,
  formatValue,
  formatDate,
  color = colors.primary,
}: {
  points: LinePoint[];
  formatValue: (value: number) => string;
  formatDate: (date: string) => string;
  color?: string;
}) {
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  const values = points.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < Math.max(1, max * 0.02)) {
    // A flat line sits in the middle instead of stretching tiny changes over the chart.
    const pad = Math.max(1, max * 0.05);
    min -= pad;
    max += pad;
  } else {
    const pad = (max - min) * 0.1;
    min = Math.max(0, min - pad);
    max += pad;
  }
  const t0 = dayMs(points[0].date);
  const t1 = dayMs(points[points.length - 1].date);
  const plotW = Math.max(1, width - PAD_X * 2);
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const x = (date: string) => (t1 === t0 ? PAD_X + plotW / 2 : PAD_X + ((dayMs(date) - t0) / (t1 - t0)) * plotW);
  const y = (value: number) => PAD_TOP + (1 - (value - min) / (max - min)) * plotH;

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const grid = [max, (min + max) / 2, min];

  const pick = (e: GestureResponderEvent) => {
    const touchX = e.nativeEvent.locationX;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - touchX) < Math.abs(x(points[best].date) - touchX)) best = i;
    });
    setActive(best);
  };

  const shown = points[active ?? points.length - 1];
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <View
      accessible
      accessibilityLabel={`${formatDate(first.date)}: ${formatValue(first.value)}. ${formatDate(last.date)}: ${formatValue(last.value)}.`}
    >
      <Text style={styles.readout}>
        <Text style={styles.readoutValue}>{formatValue(shown.value)}</Text> · {formatDate(shown.date)}
      </Text>
      <View
        style={styles.plot}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        // Let the page scroll take over when the finger moves up or down.
        onResponderTerminationRequest={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        onResponderRelease={() => setActive(null)}
        onResponderTerminate={() => setActive(null)}
      >
        {width > 0 && (
          <Svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`}>
            {grid.map((g, i) => (
              <Line key={i} x1={0} x2={width} y1={y(g)} y2={y(g)} stroke={colors.border} strokeWidth={1} />
            ))}
            {points.length > 1 && (
              <Path d={path} stroke={color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            )}
            {points.length <= MAX_DOTS &&
              points.map((p) => <Circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={2.5} fill={color} />)}
            {active !== null && (
              <Line
                x1={x(shown.date)}
                x2={x(shown.date)}
                y1={PAD_TOP}
                y2={HEIGHT - PAD_BOTTOM}
                stroke={colors.textMuted}
                strokeWidth={1}
              />
            )}
            <Circle cx={x(shown.date)} cy={y(shown.value)} r={5} fill={color} stroke={colors.surface} strokeWidth={2} />
          </Svg>
        )}
        <Text style={[styles.gridLabel, { top: y(grid[0]) + 2 }]}>{formatValue(grid[0])}</Text>
        <Text style={[styles.gridLabel, { top: y(grid[2]) - 14 }]}>{formatValue(grid[2])}</Text>
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisLabel}>{formatDate(first.date)}</Text>
        {points.length > 1 && <Text style={styles.axisLabel}>{formatDate(last.date)}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: {
    color: colors.textMuted,
    fontSize: 13,
    marginBottom: 4,
  },
  readoutValue: {
    color: colors.text,
    fontWeight: '700',
  },
  plot: {
    height: HEIGHT,
  },
  gridLabel: {
    position: 'absolute',
    left: 0,
    color: colors.textMuted,
    fontSize: 10,
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  axisLabel: {
    color: colors.textMuted,
    fontSize: 11,
  },
});
