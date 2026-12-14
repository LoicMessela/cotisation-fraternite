import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { colors, spacing } from '../theme/tokens';

const STAGE_SIZE = 240;
const STAGE_CENTER = STAGE_SIZE / 2;
const FIGURE_COUNT = 10;
const STEP_DEG = 360 / FIGURE_COUNT; // 36deg
const RING_RADIUS = 88;
const BRIDGE_RADIUS = 83;
const FIGURE_BOX = 44;
const BRIDGE_WIDTH = 34;
const BRIDGE_HEIGHT = 12;

const COBALT_LIGHT = '#2563EB';
const COBALT_MID = '#1D4ED8';
const COBALT_DEEP = '#1E3A8A';

interface RingNode {
  index: number;
  figureLeft: number;
  figureTop: number;
  figureRotDeg: string;
  bridgeLeft: number;
  bridgeTop: number;
  bridgeRotDeg: string;
}

const RING_NODES: RingNode[] = Array.from({ length: FIGURE_COUNT }, (_, i) => {
  const figAngleRad = ((-90 + i * STEP_DEG) * Math.PI) / 180;
  const figX = STAGE_CENTER + RING_RADIUS * Math.cos(figAngleRad);
  const figY = STAGE_CENTER + RING_RADIUS * Math.sin(figAngleRad);

  const midAngleRad = ((-90 + (i + 0.5) * STEP_DEG) * Math.PI) / 180;
  const bridgeX = STAGE_CENTER + BRIDGE_RADIUS * Math.cos(midAngleRad);
  const bridgeY = STAGE_CENTER + BRIDGE_RADIUS * Math.sin(midAngleRad);

  return {
    index: i,
    figureLeft: figX - FIGURE_BOX / 2,
    figureTop: figY - FIGURE_BOX / 2,
    figureRotDeg: `${i * STEP_DEG}deg`,
    bridgeLeft: bridgeX - BRIDGE_WIDTH / 2,
    bridgeTop: bridgeY - BRIDGE_HEIGHT / 2,
    bridgeRotDeg: `${(i + 0.5) * STEP_DEG}deg`,
  };
});

export interface LoadingSplashProps {
  onFinish: () => void;
}

export function LoadingSplash({ onFinish }: LoadingSplashProps) {
  const containerOpacity = useRef(new Animated.Value(0)).current;
  const ringScale = useRef(new Animated.Value(1)).current;
  const ringRotate = useRef(new Animated.Value(0)).current;
  const progressScale = useRef(new Animated.Value(0)).current;

  const figureAnims = useRef(
    Array.from({ length: FIGURE_COUNT }, () => new Animated.Value(0))
  ).current;
  const bridgeAnims = useRef(
    Array.from({ length: FIGURE_COUNT }, () => new Animated.Value(0))
  ).current;

  const finishedRef = useRef(false);

  useEffect(() => {
    const finishOnce = () => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      onFinish();
    };

    const silkyEase = Easing.bezier(0.22, 1, 0.36, 1);

    const figureEntries = figureAnims.map((anim, i) =>
      Animated.sequence([
        Animated.delay(100 + i * 130),
        Animated.timing(anim, {
          toValue: 1,
          duration: 280,
          easing: silkyEase,
          useNativeDriver: true,
        }),
      ])
    );

    const bridgeEntries = bridgeAnims.map((anim, i) =>
      Animated.sequence([
        Animated.delay(190 + i * 130),
        Animated.timing(anim, {
          toValue: 1,
          duration: 230,
          easing: silkyEase,
          useNativeDriver: true,
        }),
      ])
    );

    const ringSettle = Animated.sequence([
      Animated.delay(1700),
      Animated.parallel([
        Animated.sequence([
          Animated.timing(ringScale, {
            toValue: 1.04,
            duration: 280,
            easing: silkyEase,
            useNativeDriver: true,
          }),
          Animated.timing(ringScale, {
            toValue: 1,
            duration: 380,
            easing: silkyEase,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(ringRotate, {
          toValue: 1,
          duration: 660,
          easing: silkyEase,
          useNativeDriver: true,
        }),
      ]),
    ]);

    const anim = Animated.sequence([
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 1,
          duration: 280,
          easing: silkyEase,
          useNativeDriver: true,
        }),
        Animated.timing(progressScale, {
          toValue: 1,
          duration: 2360,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        ...figureEntries,
        ...bridgeEntries,
        ringSettle,
      ]),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 300,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    anim.start(({ finished }) => {
      if (finished) {
        finishOnce();
      }
    });

    const safetyTimer = setTimeout(finishOnce, 3200);

    return () => {
      clearTimeout(safetyTimer);
      anim.stop();
    };
  }, [
    bridgeAnims,
    containerOpacity,
    figureAnims,
    onFinish,
    progressScale,
    ringRotate,
    ringScale,
  ]);

  const ringRotateDeg = ringRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '14deg'],
  });

  return (
    <Animated.View style={[styles.container, { opacity: containerOpacity }]}>
      <View style={styles.centerContent}>
        <Animated.View
          style={[
            styles.stage,
            {
              transform: [{ scale: ringScale }, { rotate: ringRotateDeg }],
            },
          ]}
          accessibilityLabel="Cotisation Fraternité"
        >
          {/* Connecting cobalt hand-bridges rendered beneath figure shoulders */}
          {RING_NODES.map((node) => {
            const anim = bridgeAnims[node.index];
            const scaleX = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0.01, 1],
            });
            const scaleY = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0.65, 1],
            });

            return (
              <Animated.View
                key={`bridge-${node.index}`}
                style={[
                  styles.bridgeWrap,
                  {
                    left: node.bridgeLeft,
                    top: node.bridgeTop,
                    opacity: anim,
                    transform: [
                      { rotate: node.bridgeRotDeg },
                      { scaleX },
                      { scaleY },
                    ],
                  },
                ]}
              >
                <View style={styles.bridgeShadow} />
                <View style={styles.bridgeArmBand} />
                <View style={styles.claspedHands}>
                  <View style={styles.claspSpecular} />
                </View>
              </Animated.View>
            );
          })}

          {/* 10 stylized 3D-shaded royal/cobalt-blue figures around the ring */}
          {RING_NODES.map((node) => {
            const anim = figureAnims[node.index];
            const scale = anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0.65, 1],
            });

            return (
              <Animated.View
                key={`figure-${node.index}`}
                style={[
                  styles.figureWrap,
                  {
                    left: node.figureLeft,
                    top: node.figureTop,
                    opacity: anim,
                    transform: [{ rotate: node.figureRotDeg }, { scale }],
                  },
                ]}
              >
                {/* Soft contact shadow on warm paper */}
                <View style={styles.contactShadow} />

                {/* Reaching tangential arm stubs */}
                <View style={styles.armsBar} />

                {/* 3D-shaded cobalt torso / shoulders */}
                <View style={styles.torso}>
                  <View style={styles.torsoSpecular} />
                </View>

                {/* Spherical 3D-shaded head with soft specular highlight */}
                <View style={styles.head}>
                  <View style={styles.headShade} />
                  <View style={styles.headSpecular} />
                </View>
              </Animated.View>
            );
          })}
        </Animated.View>

        <Text style={styles.title}>Cotisation Fraternité</Text>
        <Text style={styles.subtitle}>Solidarité · Épargne · Confiance</Text>
      </View>

      <View style={styles.progressWrap}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[
              styles.progressFill,
              {
                transform: [{ scaleX: progressScale }],
              },
            ]}
          />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: 72,
    paddingBottom: 56,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  stage: {
    width: STAGE_SIZE,
    height: STAGE_SIZE,
    borderRadius: STAGE_CENTER,
    backgroundColor: colors.background,
    marginBottom: spacing.xl,
  },
  figureWrap: {
    position: 'absolute',
    width: FIGURE_BOX,
    height: FIGURE_BOX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactShadow: {
    position: 'absolute',
    bottom: 6,
    width: 30,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(30, 58, 138, 0.14)',
  },
  armsBar: {
    position: 'absolute',
    top: 21,
    width: 38,
    height: 6,
    borderRadius: 3,
    backgroundColor: COBALT_LIGHT,
    borderBottomWidth: 1,
    borderBottomColor: COBALT_DEEP,
  },
  torso: {
    position: 'absolute',
    top: 18,
    width: 28,
    height: 14,
    borderRadius: 8,
    backgroundColor: COBALT_MID,
    borderBottomWidth: 2,
    borderBottomColor: COBALT_DEEP,
    overflow: 'hidden',
    alignItems: 'center',
  },
  torsoSpecular: {
    marginTop: 2,
    width: 14,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  head: {
    position: 'absolute',
    top: 6,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: COBALT_LIGHT,
    borderBottomWidth: 2,
    borderBottomColor: COBALT_DEEP,
    overflow: 'hidden',
  },
  headShade: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'rgba(30, 58, 138, 0.28)',
  },
  headSpecular: {
    position: 'absolute',
    top: 2,
    left: 3,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  bridgeWrap: {
    position: 'absolute',
    width: BRIDGE_WIDTH,
    height: BRIDGE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bridgeShadow: {
    position: 'absolute',
    bottom: 0,
    width: BRIDGE_WIDTH - 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(30, 58, 138, 0.12)',
  },
  bridgeArmBand: {
    width: BRIDGE_WIDTH,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: COBALT_LIGHT,
    borderBottomWidth: 1,
    borderBottomColor: COBALT_DEEP,
  },
  claspedHands: {
    position: 'absolute',
    width: 10,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: COBALT_MID,
    borderBottomWidth: 1,
    borderBottomColor: COBALT_DEEP,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 1,
  },
  claspSpecular: {
    width: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.3,
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: spacing.sm,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: colors.textSecondary,
    textAlign: 'center',
  },
  progressWrap: {
    width: '100%',
    maxWidth: 220,
  },
  progressTrack: {
    width: '100%',
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  progressFill: {
    width: '100%',
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.primary,
    transformOrigin: 'left',
  },
});
