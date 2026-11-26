import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { getPaletteById } from '../constants/palettes';
import { NameItem, SpinSpeedPreset } from '../types';
import { playTickSound } from '../utils/audio';
import { secureRandomFloat } from '../utils/random';

export interface WheelCanvasHandle {
  startSpin: (winnerGlobalIndex: number) => void;
  pauseSpin: () => void;
  resumeSpin: () => void;
  resetWheel: () => void;
}

interface WheelCanvasProps {
  items: NameItem[];
  paletteId: string;
  spinDurationSec: number;
  spinSpeed: SpinSpeedPreset;
  soundEnabled: boolean;
  isSpinning: boolean;
  isPaused: boolean;
  isFullscreen?: boolean;
  onSpinFinished: (winner: NameItem, winnerIndex: number) => void;
  onCenterClick?: () => void;
}

const MAX_RENDERED_SLICES = 120;

function normalizeAngle(rad: number): number {
  const twoPi = Math.PI * 2;
  return ((rad % twoPi) + twoPi) % twoPi;
}

/**
 * Smooth deceleration curve: fast launch, natural long coasting slowdown.
 */
function easeOutQuartic(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

function getExtraTurns(speed: SpinSpeedPreset, durationSec: number): number {
  const speedMultiplier =
    speed === 'slow' ? 0.85 : speed === 'normal' ? 1.35 : speed === 'fast' ? 2.0 : 2.8;
  return Math.max(4, Math.round(durationSec * speedMultiplier));
}

export const WheelCanvas = forwardRef<WheelCanvasHandle, WheelCanvasProps>(
  (
    {
      items,
      paletteId,
      spinDurationSec,
      spinSpeed,
      soundEnabled,
      isSpinning,
      isPaused,
      isFullscreen = false,
      onSpinFinished,
      onCenterClick,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const offscreenWheelRef = useRef<HTMLCanvasElement | null>(null);

    const [canvasSize, setCanvasSize] = useState(520);

    // Animation state stored in refs for 60fps requestAnimationFrame loop
    const rotationRef = useRef<number>(-Math.PI / 2);
    const animRef = useRef<{
      active: boolean;
      paused: boolean;
      startRot: number;
      endRot: number;
      elapsedMs: number;
      totalDurationMs: number;
      lastFrameTs: number | null;
      winnerGlobalIndex: number;
      winnerItem: NameItem | null;
      displayItems: NameItem[];
      lastSliceIndex: number;
      pointerKick: number;
      rafId: number | null;
    }>({
      active: false,
      paused: false,
      startRot: -Math.PI / 2,
      endRot: -Math.PI / 2,
      elapsedMs: 0,
      totalDurationMs: 5000,
      lastFrameTs: null,
      winnerGlobalIndex: 0,
      winnerItem: null,
      displayItems: [],
      lastSliceIndex: -1,
      pointerKick: 0,
      rafId: null,
    });

    const soundEnabledRef = useRef(soundEnabled);
    soundEnabledRef.current = soundEnabled;

    const onSpinFinishedRef = useRef(onSpinFinished);
    onSpinFinishedRef.current = onSpinFinished;

    // Build visual slice list (exact 1:1 when <= 120 items, representative 120 slices when > 120)
    const buildDisplayItems = useCallback(
      (
        allItems: NameItem[],
        forcedWinnerGlobalIdx?: number
      ): { display: NameItem[]; displayWinnerIdx: number } => {
        if (allItems.length === 0) {
          return { display: [], displayWinnerIdx: 0 };
        }
        if (allItems.length <= MAX_RENDERED_SLICES) {
          return {
            display: allItems,
            displayWinnerIdx: forcedWinnerGlobalIdx ?? 0,
          };
        }

        const step = allItems.length / MAX_RENDERED_SLICES;
        const sampled: NameItem[] = [];
        for (let i = 0; i < MAX_RENDERED_SLICES; i++) {
          const idx = Math.min(allItems.length - 1, Math.floor(i * step));
          sampled.push(allItems[idx]);
        }

        let displayWinnerIdx = 0;
        if (typeof forcedWinnerGlobalIdx === 'number') {
          displayWinnerIdx = Math.min(
            MAX_RENDERED_SLICES - 1,
            Math.floor(forcedWinnerGlobalIdx / step)
          );
          sampled[displayWinnerIdx] = allItems[forcedWinnerGlobalIdx];
        }

        return { display: sampled, displayWinnerIdx };
      },
      []
    );

    // Pre-render the static wheel disk onto a square offscreen canvas centered at (size/2, size/2)
    const rebuildOffscreenWheel = useCallback(
      (displayItems: NameItem[], pixelSize: number) => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetPx = Math.round(pixelSize * dpr);
        if (!offscreenWheelRef.current) {
          offscreenWheelRef.current = document.createElement('canvas');
        }
        const off = offscreenWheelRef.current;
        off.width = targetPx;
        off.height = targetPx;

        const ctx = off.getContext('2d');
        if (!ctx) return;

        ctx.save();
        ctx.scale(dpr, dpr);

        const cx = pixelSize / 2;
        const cy = pixelSize / 2;
        const outerRadius = pixelSize * 0.405;
        const palette = getPaletteById(paletteId);

        if (displayItems.length === 0) {
          // Decorative empty wheel face with subtle 12-spoke classroom motif
          const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, outerRadius);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.55, '#EFF6FF');
          grad.addColorStop(1, '#DBEAFE');
          ctx.beginPath();
          ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
          ctx.fillStyle = grad;
          ctx.fill();

          const spokeCount = 12;
          for (let i = 0; i < spokeCount; i++) {
            const a = (i / spokeCount) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + Math.cos(a) * outerRadius, cy + Math.sin(a) * outerRadius);
            ctx.strokeStyle = 'rgba(147, 197, 253, 0.45)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.setLineDash([7, 7]);
          ctx.arc(cx, cy, outerRadius * 0.72, 0, Math.PI * 2);
          ctx.strokeStyle = '#60A5FA';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
          return;
        }

        const count = displayItems.length;
        const sliceAngle = (Math.PI * 2) / count;

        for (let i = 0; i < count; i++) {
          const startAngle = i * sliceAngle;
          const endAngle = startAngle + sliceAngle;
          let colorIdx = i % palette.colors.length;
          if (i === count - 1 && count > 1 && colorIdx === 0) {
            colorIdx = Math.min(1, palette.colors.length - 1);
          }
          const sliceColor = palette.colors[colorIdx];

          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, outerRadius, startAngle, endAngle);
          ctx.closePath();
          ctx.fillStyle = sliceColor.bg;
          ctx.fill();

          // Crisp divider border
          ctx.lineWidth = count > 60 ? 0.85 : 2;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.stroke();

          // Draw radial label when slices are legible
          if (count <= 120) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(startAngle + sliceAngle / 2);

            const fontSize =
              count <= 6
                ? Math.max(15, pixelSize * 0.036)
                : count <= 14
                ? Math.max(12.5, pixelSize * 0.029)
                : count <= 28
                ? Math.max(10.5, pixelSize * 0.022)
                : count <= 50
                ? Math.max(9, pixelSize * 0.017)
                : count <= 80
                ? Math.max(7.5, pixelSize * 0.013)
                : 6.5;

            ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
            ctx.fillStyle = sliceColor.text;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';

            const maxTextWidth = outerRadius * 0.62;
            const rawName = displayItems[i].name;
            let label = rawName;

            if (ctx.measureText(label).width > maxTextWidth) {
              while (label.length > 2 && ctx.measureText(label + '…').width > maxTextWidth) {
                label = label.slice(0, -1);
              }
              label = label + '…';
            }

            if (sliceColor.text === '#FFFFFF') {
              ctx.shadowColor = 'rgba(15, 23, 42, 0.38)';
              ctx.shadowBlur = 3;
            }

            ctx.fillText(label, outerRadius * 0.88, 0);
            ctx.restore();
          }
        }

        // Physical rim peg pins at slice boundaries (up to 60 pins for visual crispness)
        const pegStep = Math.max(1, Math.ceil(count / 60));
        for (let i = 0; i < count; i += pegStep) {
          const a = i * sliceAngle;
          const px = cx + Math.cos(a) * (outerRadius - 4);
          const py = cy + Math.sin(a) * (outerRadius - 4);
          ctx.beginPath();
          ctx.arc(px, py, Math.max(2, pixelSize * 0.0055), 0, Math.PI * 2);
          ctx.fillStyle = '#FEF08A';
          ctx.fill();
          ctx.lineWidth = 0.8;
          ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
          ctx.stroke();
        }

        // Subtle 3D dome shading & inner decorative collar ring
        const domeGrad = ctx.createRadialGradient(
          cx - outerRadius * 0.16,
          cy - outerRadius * 0.16,
          outerRadius * 0.08,
          cx,
          cy,
          outerRadius
        );
        domeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
        domeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.0)');
        domeGrad.addColorStop(1, 'rgba(15, 23, 42, 0.2)');

        ctx.beginPath();
        ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
        ctx.fillStyle = domeGrad;
        ctx.fill();

        // Subtle golden decorative inner ring framing the center hub
        ctx.beginPath();
        ctx.arc(cx, cy, outerRadius * 0.27, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.restore();
      },
      [paletteId]
    );

    // Draw full composite frame: shadow + outer gold/indigo bezel + bulbs + wheel + hub + crown pointer
    const drawFrame = useCallback(() => {
      const canvas = canvasRef.current;
      const offscreen = offscreenWheelRef.current;
      if (!canvas) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = canvasSize;
      if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size * 0.52;
      const wheelRadius = size * 0.405;
      const bezelRadius = size * 0.445;

      // 1. Soft 3D ambient shadow behind the wheel disk
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy + 8, bezelRadius + 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.2)';
      ctx.filter = 'blur(12px)';
      ctx.fill();
      ctx.restore();

      // 3. Outer Gold Metallic Bevel Halo
      const goldHaloGrad = ctx.createLinearGradient(
        cx - bezelRadius,
        cy - bezelRadius,
        cx + bezelRadius,
        cy + bezelRadius
      );
      goldHaloGrad.addColorStop(0, '#FEF08A');
      goldHaloGrad.addColorStop(0.35, '#F59E0B');
      goldHaloGrad.addColorStop(0.65, '#FACC15');
      goldHaloGrad.addColorStop(1, '#B45309');

      ctx.beginPath();
      ctx.arc(cx, cy, bezelRadius + 4.5, 0, Math.PI * 2);
      ctx.fillStyle = goldHaloGrad;
      ctx.fill();

      // 4. Main Deep Indigo/Royal Blue Carnival Bezel Ring
      const bezelGrad = ctx.createLinearGradient(0, cy - bezelRadius, 0, cy + bezelRadius);
      bezelGrad.addColorStop(0, '#2563EB');
      bezelGrad.addColorStop(0.45, '#1E1B4B');
      bezelGrad.addColorStop(1, '#312E81');

      ctx.beginPath();
      ctx.arc(cx, cy, bezelRadius, 0, Math.PI * 2);
      ctx.fillStyle = bezelGrad;
      ctx.fill();

      // Inner sunlit gold border ring
      ctx.beginPath();
      ctx.arc(cx, cy, wheelRadius + 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // 5. Rotated offscreen wheel bitmap
      if (offscreen) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rotationRef.current);
        ctx.drawImage(offscreen, -size / 2, -size / 2, size, size);
        ctx.restore();
      }

      // 6. 24 Glowing Marquee Bulbs around the bezel
      const studCount = 24;
      const studRadius = (bezelRadius + wheelRadius + 3.5) / 2;
      const activePhase = animRef.current.active
        ? Math.floor(animRef.current.elapsedMs / 95) % 3
        : 0;

      for (let i = 0; i < studCount; i++) {
        const a = (i / studCount) * Math.PI * 2;
        const sx = cx + Math.cos(a) * studRadius;
        const sy = cy + Math.sin(a) * studRadius;
        const isLit = animRef.current.active ? i % 3 === activePhase : i % 2 === 0;
        const bulbR = Math.max(3.2, size * 0.0088);

        if (isLit) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(sx, sy, bulbR * 1.75, 0, Math.PI * 2);
          ctx.fillStyle = animRef.current.active
            ? 'rgba(250, 204, 21, 0.45)'
            : 'rgba(253, 224, 71, 0.25)';
          ctx.fill();
          ctx.restore();
        }

        const bulbGrad = ctx.createRadialGradient(
          sx - bulbR * 0.3,
          sy - bulbR * 0.3,
          0.5,
          sx,
          sy,
          bulbR
        );
        if (isLit) {
          bulbGrad.addColorStop(0, '#FFFFFF');
          bulbGrad.addColorStop(0.55, '#FEF08A');
          bulbGrad.addColorStop(1, '#F59E0B');
        } else {
          bulbGrad.addColorStop(0, '#FFFFFF');
          bulbGrad.addColorStop(0.7, '#E2E8F0');
          bulbGrad.addColorStop(1, '#94A3B8');
        }

        ctx.beginPath();
        ctx.arc(sx, sy, bulbR, 0, Math.PI * 2);
        ctx.fillStyle = bulbGrad;
        ctx.fill();
      }

      // 7. Sculpted 3D Center Medallion Hub
      const hubRadius = Math.max(28, size * 0.084);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy + 4, hubRadius + 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.fill();

      // Gold outer hub collar
      const collarGrad = ctx.createLinearGradient(
        cx - hubRadius,
        cy - hubRadius,
        cx + hubRadius,
        cy + hubRadius
      );
      collarGrad.addColorStop(0, '#FEF08A');
      collarGrad.addColorStop(0.5, '#F59E0B');
      collarGrad.addColorStop(1, '#B45309');

      ctx.beginPath();
      ctx.arc(cx, cy, hubRadius + 4, 0, Math.PI * 2);
      ctx.fillStyle = collarGrad;
      ctx.fill();

      // Ivory / bright 3D center dome
      const hubGrad = ctx.createRadialGradient(
        cx - hubRadius * 0.3,
        cy - hubRadius * 0.3,
        2,
        cx,
        cy,
        hubRadius
      );
      hubGrad.addColorStop(0, '#FFFFFF');
      hubGrad.addColorStop(0.72, '#F8FAFC');
      hubGrad.addColorStop(1, '#DBEAFE');

      ctx.beginPath();
      ctx.arc(cx, cy, hubRadius - 1, 0, Math.PI * 2);
      ctx.fillStyle = hubGrad;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Hub label
      ctx.fillStyle = items.length > 0 ? '#1E3A8A' : '#64748B';
      ctx.font = `800 ${Math.max(12, Math.round(hubRadius * 0.37))}px "Outfit", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(items.length > 0 ? 'QUAY' : 'TRỐNG', cx, cy + 1);
      ctx.restore();

      // 8. Ornate 3D Crown Top Pointer (Kim chỉ cố định phía trên) with spring deflection
      const pointerTipY = cy - wheelRadius + 12;
      const pointerHingeY = cy - bezelRadius - 6;
      const pointerHalfW = size * 0.038;
      const kickAngle = -animRef.current.pointerKick * 0.25;

      ctx.save();
      ctx.translate(cx, pointerHingeY);
      ctx.rotate(kickAngle);
      ctx.translate(-cx, -pointerHingeY);

      // Pointer shadow
      ctx.beginPath();
      ctx.moveTo(cx, pointerTipY + 4);
      ctx.lineTo(cx - pointerHalfW, pointerHingeY + 3);
      ctx.lineTo(cx + pointerHalfW, pointerHingeY + 3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.fill();

      // Pointer body (Gold -> Orange -> Crimson 3D jewel gradient)
      const ptrGrad = ctx.createLinearGradient(cx - pointerHalfW, pointerHingeY, cx + pointerHalfW, pointerTipY);
      ptrGrad.addColorStop(0, '#FDE047');
      ptrGrad.addColorStop(0.45, '#F97316');
      ptrGrad.addColorStop(1, '#E11D48');

      ctx.beginPath();
      ctx.moveTo(cx, pointerTipY);
      ctx.lineTo(cx - pointerHalfW, pointerHingeY - 2);
      ctx.quadraticCurveTo(cx, pointerHingeY - size * 0.032, cx + pointerHalfW, pointerHingeY - 2);
      ctx.closePath();
      ctx.fillStyle = ptrGrad;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Gold hinge cap & pearl rivet on pointer
      ctx.beginPath();
      ctx.arc(cx, pointerHingeY, size * 0.017, 0, Math.PI * 2);
      ctx.fillStyle = '#FACC15';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, pointerHingeY, size * 0.007, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }, [canvasSize, items.length]);

    // Responsive sizing observer
    useEffect(() => {
      const updateSize = () => {
        if (!containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        const maxAvailable = Math.min(
          rect.width || 560,
          isFullscreen ? window.innerHeight * 0.72 : 580
        );
        const clamped = Math.max(290, Math.min(isFullscreen ? 650 : 540, Math.floor(maxAvailable)));
        setCanvasSize(clamped);
      };

      updateSize();
      const ro = new ResizeObserver(updateSize);
      if (containerRef.current) ro.observe(containerRef.current);
      window.addEventListener('resize', updateSize);
      return () => {
        ro.disconnect();
        window.removeEventListener('resize', updateSize);
      };
    }, [isFullscreen]);

    // Rebuild offscreen wheel whenever items (when idle), palette, or size changes
    useEffect(() => {
      if (animRef.current.active) return;
      const { display } = buildDisplayItems(items);
      animRef.current.displayItems = display;
      rebuildOffscreenWheel(display, canvasSize);
      drawFrame();
    }, [items, paletteId, canvasSize, buildDisplayItems, rebuildOffscreenWheel, drawFrame]);

    // Redraw once custom web fonts finish loading
    useEffect(() => {
      if (typeof document === 'undefined' || !('fonts' in document)) return;
      let cancelled = false;
      document.fonts.ready.then(() => {
        if (cancelled || animRef.current.active) return;
        const { display } = buildDisplayItems(items);
        animRef.current.displayItems = display;
        rebuildOffscreenWheel(display, canvasSize);
        drawFrame();
      });
      return () => {
        cancelled = true;
      };
    }, [items, canvasSize, buildDisplayItems, rebuildOffscreenWheel, drawFrame]);

    // Animation loop runner
    const runLoop = useCallback(() => {
      const state = animRef.current;

      const step = (ts: number) => {
        if (!state.active) {
          state.rafId = null;
          return;
        }

        if (state.paused) {
          state.lastFrameTs = null;
          state.rafId = null;
          drawFrame();
          return;
        }

        if (state.lastFrameTs === null) {
          state.lastFrameTs = ts;
        }
        const delta = Math.min(50, ts - state.lastFrameTs);
        state.lastFrameTs = ts;
        state.elapsedMs += delta;

        const progress = Math.min(1, state.elapsedMs / state.totalDurationMs);
        const eased = easeOutQuartic(progress);
        const currentRot = state.startRot + (state.endRot - state.startRot) * eased;
        rotationRef.current = currentRot;

        // Detect slice boundary crossing at top pointer (-Math.PI / 2)
        const count = state.displayItems.length;
        if (count > 0) {
          const sliceAngle = (Math.PI * 2) / count;
          const pointerInWheel = normalizeAngle(-Math.PI / 2 - currentRot);
          const sliceUnderPointer = Math.floor(pointerInWheel / sliceAngle) % count;

          if (sliceUnderPointer !== state.lastSliceIndex) {
            if (state.lastSliceIndex !== -1) {
              state.pointerKick = 1;
              if (soundEnabledRef.current) {
                playTickSound(1 - eased);
              }
            }
            state.lastSliceIndex = sliceUnderPointer;
          }
        }

        // Smoothly decay pointer spring deflection
        state.pointerKick *= 0.8;
        if (state.pointerKick < 0.02) state.pointerKick = 0;

        drawFrame();

        if (progress >= 1) {
          state.active = false;
          state.paused = false;
          state.pointerKick = 0;
          state.rafId = null;
          drawFrame();
          if (state.winnerItem) {
            onSpinFinishedRef.current(state.winnerItem, state.winnerGlobalIndex);
          }
          return;
        }

        state.rafId = requestAnimationFrame(step);
      };

      if (state.rafId !== null) {
        cancelAnimationFrame(state.rafId);
      }
      state.rafId = requestAnimationFrame(step);
    }, [drawFrame]);

    // Imperative wheel controls
    useImperativeHandle(
      ref,
      () => ({
        startSpin: (winnerGlobalIndex: number) => {
          if (items.length === 0) return;

          const clampedIndex = Math.max(0, Math.min(items.length - 1, winnerGlobalIndex));
          const winnerItem = items[clampedIndex];
          const { display, displayWinnerIdx } = buildDisplayItems(items, clampedIndex);

          const state = animRef.current;
          if (state.rafId !== null) {
            cancelAnimationFrame(state.rafId);
            state.rafId = null;
          }

          state.displayItems = display;
          rebuildOffscreenWheel(display, canvasSize);

          const count = display.length;
          const sliceAngle = (Math.PI * 2) / count;
          const jitter = (secureRandomFloat() - 0.5) * sliceAngle * 0.62;

          const desiredMod = normalizeAngle(
            -Math.PI / 2 - (displayWinnerIdx + 0.5) * sliceAngle + jitter
          );
          const currentMod = normalizeAngle(rotationRef.current);
          const forwardDelta = (desiredMod - currentMod + Math.PI * 2) % (Math.PI * 2);
          const extraTurns = getExtraTurns(spinSpeed, spinDurationSec);

          state.active = true;
          state.paused = false;
          state.startRot = rotationRef.current;
          state.endRot = rotationRef.current + extraTurns * Math.PI * 2 + forwardDelta;
          state.elapsedMs = 0;
          state.totalDurationMs = Math.max(1500, spinDurationSec * 1000);
          state.lastFrameTs = null;
          state.winnerGlobalIndex = clampedIndex;
          state.winnerItem = winnerItem;
          state.lastSliceIndex = -1;
          state.pointerKick = 0;

          runLoop();
        },
        pauseSpin: () => {
          const state = animRef.current;
          if (!state.active || state.paused) return;
          state.paused = true;
          state.lastFrameTs = null;
        },
        resumeSpin: () => {
          const state = animRef.current;
          if (!state.active || !state.paused) return;
          state.paused = false;
          state.lastFrameTs = null;
          runLoop();
        },
        resetWheel: () => {
          const state = animRef.current;
          if (state.rafId !== null) {
            cancelAnimationFrame(state.rafId);
            state.rafId = null;
          }
          state.active = false;
          state.paused = false;
          state.pointerKick = 0;
          const { display } = buildDisplayItems(items);
          state.displayItems = display;
          rebuildOffscreenWheel(display, canvasSize);
          drawFrame();
        },
      }),
      [
        items,
        canvasSize,
        spinDurationSec,
        spinSpeed,
        buildDisplayItems,
        rebuildOffscreenWheel,
        drawFrame,
        runLoop,
      ]
    );

    useEffect(() => {
      return () => {
        if (animRef.current.rafId !== null) {
          cancelAnimationFrame(animRef.current.rafId);
        }
      };
    }, []);

    // Handle click on center hub of canvas (centered at cx = size/2, cy = size*0.52)
    const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!onCenterClick || isSpinning || items.length === 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const dx = x - rect.width / 2;
      const dy = y - rect.height * 0.52;
      const hubRadius = Math.max(28, canvasSize * 0.084);
      if (Math.hypot(dx, dy) <= hubRadius + 12) {
        onCenterClick();
      }
    };

    return (
      <div
        ref={containerRef}
        className="relative flex flex-col items-center justify-center w-full select-none"
      >
        {/* Subtle luminous stage aura behind the wheel */}
        <div
          className={`pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-500 ${
            isSpinning ? 'opacity-65' : 'opacity-35'
          }`}
          style={{
            width: canvasSize * 0.82,
            height: canvasSize * 0.82,
            background:
              'radial-gradient(circle, rgba(59,130,246,0.28) 0%, rgba(124,58,237,0.18) 50%, rgba(250,204,21,0.08) 85%, transparent 100%)',
          }}
        />

        <div className="relative flex items-center justify-center">
          <canvas
            ref={canvasRef}
            onClick={handleCanvasClick}
            style={{ width: canvasSize, height: canvasSize }}
            className={`relative z-10 block transition-transform duration-200 ${
              items.length > 0 && !isSpinning ? 'cursor-pointer' : 'cursor-default'
            }`}
            aria-label="Vòng quay gọi tên ngẫu nhiên"
          />

          {/* Empty state overlay inside wheel when list is empty */}
          {items.length === 0 && (
            <div
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-8"
              style={{ paddingTop: canvasSize * 0.04 }}
              aria-live="polite"
            >
              <div className="max-w-[260px] rounded-2xl bg-white/95 px-5 py-4 text-center shadow-lg border border-blue-200">
                <p className="text-sm font-semibold text-slate-800 leading-relaxed">
                  Vui lòng nhập danh sách hoặc tải file Word, Excel để bắt đầu
                </p>
              </div>
            </div>
          )}

          {/* Paused indicator overlay */}
          {isSpinning && isPaused && (
            <div
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
              style={{ paddingTop: canvasSize * 0.04 }}
            >
              <div className="rounded-xl bg-slate-900/85 px-4 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur-xs">
                Đang tạm dừng
              </div>
            </div>
          )}
        </div>

        {/* Helpful indicator when list exceeds visual slice cap */}
        {items.length > MAX_RENDERED_SLICES && (
          <p className="mt-1 text-xs font-medium text-slate-500 text-center tabular-nums">
            Đang hiển thị {MAX_RENDERED_SLICES} nan đại diện trên vòng quay · Quay ngẫu nhiên công bằng từ toàn bộ{' '}
            <span className="font-semibold text-blue-700">{items.length.toLocaleString('vi-VN')}</span> mục
          </p>
        )}
      </div>
    );
  }
);

WheelCanvas.displayName = 'WheelCanvas';
