'use client';

/**
 * Development-only stage tools. Never shipped: DevTools only imports this
 * file when NODE_ENV !== 'production'.
 *
 *   `  (backquote)  toggle the panel   (or open the site with ?tools)
 *
 * - Perf HUD: fps, frame time, tier, pixel ratio, points, draw calls.
 * - Point cloud: pin the cloud to a preview box, pick any target, tune its
 *   view angles live and copy the manifest snippet.
 * - Character: tune framing (pads, yaw, pitch, offset) and the idle timing,
 *   orbit the model with the yaw slider, copy the values back into
 *   src/lib/stage/character.ts.
 * - Motion: tune springs and morph parameters live, copy them back into
 *   src/lib/motion/spring.ts and src/lib/stage/pointCloud.ts.
 *
 * The stage uses an orthographic camera anchored to the page layout, so the
 * free-fly camera of the earlier prototype has no equivalent here; the yaw
 * and pitch sliders cover inspection instead.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStage } from '@/components/stage/StageProvider';
import { CHARACTER_FRAMING, CHARACTER_TIMING } from '@/lib/stage/character';
import { MORPH_DEFAULTS } from '@/lib/stage/pointCloud';
import { loadShape, SHAPE_NAMES, type ShapeName } from '@/lib/stage/shapes';
import { SPRINGS } from '@/lib/motion/spring';

const panel: React.CSSProperties = {
  position: 'fixed',
  top: 12,
  right: 12,
  zIndex: 100,
  width: 300,
  maxHeight: 'calc(100dvh - 24px)',
  overflowY: 'auto',
  padding: '10px 12px 12px',
  borderRadius: 12,
  border: '1px solid #555',
  background: 'rgba(12,12,14,0.92)',
  color: '#ddd',
  font: '11px/1.45 ui-monospace, monospace',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label style={{ display: 'grid', gridTemplateColumns: '92px 1fr 44px', alignItems: 'center', gap: 6 }}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Slider({
  label,
  obj,
  k,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  obj: Record<string, unknown>;
  k: string;
  min: number;
  max: number;
  step: number;
  onChange?: () => void;
}) {
  const [v, setV] = useState(Number(obj[k]));
  return (
    <Row label={label}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onChange={(e) => {
          const n = Number(e.target.value);
          obj[k] = n;
          setV(n);
          onChange?.();
        }}
      />
      <span style={{ textAlign: 'right' }}>{v.toFixed(step < 0.01 ? 3 : 2)}</span>
    </Row>
  );
}

function Section({ title, children, copy }: { title: string; children: ReactNode; copy?: () => string }) {
  const [copied, setCopied] = useState(false);
  return (
    <section style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid #333', display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <strong style={{ color: '#c9a27f' }}>{title}</strong>
        {copy && (
          <button
            type="button"
            style={{ color: copied ? '#8f8' : '#aaa' }}
            onClick={() => {
              navigator.clipboard?.writeText(copy());
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
          >
            {copied ? 'copied' : 'copy'}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

const morph = MORPH_DEFAULTS as unknown as Record<string, unknown>;
const fmt = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v), 2);

export function StageTools() {
  const { stage } = useStage();
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState('');
  const [pin, setPin] = useState(false);
  const [shape, setShape] = useState<ShapeName>('studypet');
  const [view, setView] = useState<{ pitch: number; yaw: number } | null>(null);
  const preview = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('tools')) setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === '`' && !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'))) setOpen((o) => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open || !stage) return;
    const id = setInterval(() => {
      const s = stage.stats;
      setStats(
        `${s.fps.toFixed(0)} fps · ${s.frameMs.toFixed(1)} ms\n` +
          `tier ${s.tier} · dpr ${s.dpr.toFixed(2)} · ${s.points} pts\n` +
          `${s.calls} calls · ${s.triangles} tris · cloud ${s.cloud}`,
      );
    }, 250);
    return () => clearInterval(id);
  }, [open, stage]);

  // preview slot: registered like any page slot, pinned while enabled
  useEffect(() => {
    const el = preview.current;
    if (!stage || !el || !pin) return;
    const handle = stage.registerSlot(el, shape);
    stage.debugPin(el);
    return () => {
      stage.debugPin(null);
      handle.dispose();
    };
  }, [stage, pin, shape]);

  // the selected target's view angles, edited in place
  useEffect(() => {
    if (!stage) return;
    let cancelled = false;
    loadShape(shape, stage.tier.points).then((s) => !cancelled && setView(s.info.view));
    return () => {
      cancelled = true;
    };
  }, [stage, shape]);

  if (!open) return null;
  return (
    <>
      {pin && (
        <div
          ref={preview}
          style={{
            position: 'fixed',
            left: 'calc(50% - 160px)',
            top: 'calc(42% - 160px)',
            width: 320,
            height: 320,
            zIndex: 99,
            border: '1px dashed #c9a27f88',
            borderRadius: 12,
            pointerEvents: 'none',
          }}
        />
      )}
      <aside style={panel} aria-label="Stage dev tools">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <strong>stage tools</strong>
          <button type="button" onClick={() => setOpen(false)}>
            close `
          </button>
        </div>
        <pre style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', color: '#9f9' }}>{stage ? stats : 'stage not running (no WebGL or ?nogl)'}</pre>
        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          {['low', 'medium', 'high'].map((q) => (
            <a key={q} href={`?quality=${q}&tools`} style={{ textDecoration: 'underline' }}>
              {q}
            </a>
          ))}
        </div>

        <Section title="point cloud" copy={() => fmt({ [shape]: { view } })}>
          <Row label="preview">
            <input type="checkbox" checked={pin} onChange={(e) => setPin(e.target.checked)} />
            <span />
          </Row>
          <Row label="target">
            <select value={shape} onChange={(e) => setShape(e.target.value as ShapeName)} style={{ background: '#222' }}>
              {SHAPE_NAMES.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
            <span />
          </Row>
          {view && (
            <div key={shape}>
              <Slider label="view pitch" obj={view} k="pitch" min={-90} max={90} step={1} onChange={() => stage?.debugRefit()} />
              <Slider label="view yaw" obj={view} k="yaw" min={-180} max={180} step={1} onChange={() => stage?.debugRefit()} />
            </div>
          )}
        </Section>

        <Section title="character framing" copy={() => fmt(CHARACTER_FRAMING)}>
          <Slider label="topPad" obj={CHARACTER_FRAMING} k="topPad" min={-0.2} max={0.3} step={0.005} />
          <Slider label="bottomPad" obj={CHARACTER_FRAMING} k="bottomPad" min={-0.2} max={0.3} step={0.005} />
          <Slider label="yaw (orbit)" obj={CHARACTER_FRAMING} k="baseYaw" min={-3.14} max={3.14} step={0.01} />
          <Slider label="pitch" obj={CHARACTER_FRAMING} k="basePitch" min={-0.6} max={0.6} step={0.01} />
          <Slider label="xOffset" obj={CHARACTER_FRAMING} k="xOffset" min={-0.3} max={0.3} step={0.005} />
        </Section>

        <Section title="character timing" copy={() => fmt(CHARACTER_TIMING)}>
          <Slider label="nod Hz" obj={CHARACTER_TIMING} k="nodHz" min={0} max={3} step={0.01} />
          <Slider label="nod amount" obj={CHARACTER_TIMING} k="nodAmount" min={0} max={0.2} step={0.005} />
          <Slider label="sway" obj={CHARACTER_TIMING} k="swayAmount" min={0} max={0.15} step={0.005} />
          <Slider label="happy s" obj={CHARACTER_TIMING} k="happyTime" min={0.3} max={3} step={0.05} />
        </Section>

        <Section title="springs (Hz / damping)" copy={() => fmt(SPRINGS)}>
          {(Object.keys(SPRINGS) as (keyof typeof SPRINGS)[]).map((name) => (
            <div key={name}>
              <Slider label={`${name} f`} obj={SPRINGS[name]} k="frequency" min={0.2} max={6} step={0.05} />
              <Slider label={`${name} ζ`} obj={SPRINGS[name]} k="damping" min={0.2} max={1.5} step={0.01} />
            </div>
          ))}
        </Section>

        <Section title="morph" copy={() => fmt(MORPH_DEFAULTS)}>
          {/* MorphParams is an interface; edit it through a plain record view */}
          <Slider label="dur" obj={morph} k="dur" min={0.2} max={2} step={0.05} />
          <Slider label="stagger" obj={morph} k="stagger" min={0} max={1} step={0.05} />
          <Slider label="scatter" obj={morph} k="scatter" min={0} max={0.6} step={0.01} />
          <Slider label="lift" obj={morph} k="lift" min={0} max={0.3} step={0.01} />
          <Slider label="swirl" obj={morph} k="swirl" min={0} max={2} step={0.05} />
          <Slider label="tau" obj={morph} k="tau" min={0.02} max={0.5} step={0.01} />
        </Section>
      </aside>
    </>
  );
}
