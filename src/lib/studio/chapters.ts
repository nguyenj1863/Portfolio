import type { CameraPose } from './camera';
import type { LabelSpec } from './deck';
import type { Studio } from './studio';
import { homeEnter, homeUpdate } from './scenes/home';
import { factory, karbonEnter, karbonExit, KARBON_WIDE, KARBON_COMPACT } from './scenes/karbon';
import { line, kalEnter, kalExit, KAL_WIDE, KAL_COMPACT } from './scenes/kal';
import { desk, guelphEnter, guelphExit, GUELPH_WIDE, GUELPH_COMPACT } from './scenes/guelph';
import { classroom, cnEnter, cnExit, CN_WIDE, CN_COMPACT } from './scenes/codeninjas';
import { studyDesk, studyEnter, studyExit, STUDY_WIDE, STUDY_COMPACT } from './scenes/studypet';
import { triageDesk, aashaEnter, aashaExit, AASHA_WIDE, AASHA_COMPACT } from './scenes/aasha';
import { arcade, chromaEnter, chromaExit, CHROMA_WIDE, CHROMA_COMPACT } from './scenes/chromaticity';
import { town, gsEnter, gsExit, GREEN_WIDE, GREEN_COMPACT } from './scenes/greenshift';
import { site, webEnter, webExit, WEB_WIDE, WEB_COMPACT } from './scenes/website';
import { crate, aboutEnter, aboutExit, ABOUT_WIDE, ABOUT_COMPACT } from './scenes/about';
import { bside, contactEnter, contactExit, CONTACT_WIDE, CONTACT_COMPACT } from './scenes/contact';
import { THEMES } from '@/content/themes';

export type { ThemeName } from '@/content/themes';

/**
 * Chapter definitions: what is on stage for each track of the site, how the
 * camera frames it, which way the light goes (dark/light alternate), the
 * word on the deck and the record label. Behaviour lives in ./scenes.
 */

export type ChapterId =
  | 'home'
  | 'karbon'
  | 'kal'
  | 'guelph'
  | 'codeninjas'
  | 'studypet'
  | 'aasha'
  | 'chromaticity'
  | 'greenshift'
  | 'website'
  | 'about'
  | 'contact';

export interface Chapter {
  id: ChapterId;
  theme: number;
  title: string;
  label: LabelSpec;
  camera: { wide: CameraPose; compact: CameraPose };
  cameraHz?: number;
  enter(s: Studio, from: ChapterId | null, instant?: boolean): void;
  exit?(s: Studio, to: ChapterId): void;
  update?(s: Studio, dt: number): void;
  /** first ~160 ms of a transition away from this chapter */
  anticipate?(s: Studio, to: ChapterId): void;
  /** the chapter's own props (built on first use, kept while they animate out) */
  props?: Props;
}

/** A chapter's set: rises out of the deck on arrival and sinks back on leave. */
export interface Props {
  readonly gone: boolean;
  /** built already (by an earlier visit, or ahead of this one: prepare) */
  readonly prepared?: boolean;
  /** build ahead of the first visit and compile its shaders; resolves when it can be drawn without a stall */
  prepare?(s: Studio): Promise<void>;
  /** arrived, but holding back until its shaders are ready */
  readonly waiting?: boolean;
  arrive(s: Studio, instant: boolean): void;
  leave(s: Studio, instant: boolean): void;
  update(s: Studio, dt: number): void;
  /** after the actor is posed (things held in hands) */
  late?(s: Studio): void;
}

const themeValue = (id: ChapterId) => ((THEMES[id] as string) === 'light' ? 1 : 0);

const pose = (o: Partial<CameraPose> & Pick<CameraPose, 'target'>): CameraPose => ({
  az: 0,
  el: 14,
  fov: 28,
  fit: [1.7, 1.2],
  frac: [0.62, 0.8],
  shift: [0, 0],
  ...o,
});

const HOME_WIDE = pose({ target: [0, 0.56, -0.1], az: 10, el: 14, fit: [1.65, 1.24], frac: [0.55, 0.8], shift: [0.29, 0.043] });
const HOME_COMPACT = pose({ target: [0, 0.5, -0.08], az: 6, el: 15, fit: [1.55, 1.1], frac: [0.98, 0.5], shift: [0, 0.18] });

const label = (title: string, side: string): LabelSpec => ({ title, side, color: '#ff681c', ink: '#0b0b0b' });

export const CHAPTERS: Record<ChapterId, Chapter> = {
  home: {
    id: 'home',
    theme: themeValue('home'),
    title: 'JOHN NGUYEN',
    label: label('JOHN NGUYEN', 'SIDE A · 01'),
    camera: { wide: HOME_WIDE, compact: HOME_COMPACT },
    enter(s, _from, instant) {
      homeEnter(this, s, instant ?? false);
    },
    update(s, dt) {
      homeUpdate(s, dt);
    },
  },
  karbon: {
    id: 'karbon',
    theme: themeValue('karbon'),
    title: 'KARBON',
    label: label('KARBON', 'TRACK 02 · A1'),
    camera: { wide: KARBON_WIDE, compact: KARBON_COMPACT },
    props: factory,
    enter(s, _from, instant) {
      karbonEnter(s, instant ?? false);
    },
    exit(s) {
      karbonExit(s);
    },
  },
  kal: {
    id: 'kal',
    theme: themeValue('kal'),
    title: 'KAL-POLYMERS',
    label: label('KAL-POLYMERS', 'TRACK 02 · A2'),
    camera: { wide: KAL_WIDE, compact: KAL_COMPACT },
    props: line,
    enter(s, _from, instant) {
      kalEnter(s, instant ?? false);
    },
    exit(s) {
      kalExit(s);
    },
  },
  guelph: {
    id: 'guelph',
    theme: themeValue('guelph'),
    title: 'U OF GUELPH',
    label: label('U OF GUELPH', 'TRACK 02 · A3'),
    camera: { wide: GUELPH_WIDE, compact: GUELPH_COMPACT },
    props: desk,
    enter(s, _from, instant) {
      guelphEnter(s, instant ?? false);
    },
    exit(s) {
      guelphExit(s);
    },
  },
  codeninjas: {
    id: 'codeninjas',
    theme: themeValue('codeninjas'),
    title: 'CODE NINJAS',
    label: label('CODE NINJAS', 'TRACK 02 · A4'),
    camera: { wide: CN_WIDE, compact: CN_COMPACT },
    props: classroom,
    enter(s, _from, instant) {
      cnEnter(s, instant ?? false);
    },
    exit(s) {
      cnExit(s);
    },
  },
  studypet: {
    id: 'studypet',
    theme: themeValue('studypet'),
    title: 'STUDY PET',
    label: label('STUDY PET', 'TRACK 03 · B1'),
    camera: { wide: STUDY_WIDE, compact: STUDY_COMPACT },
    props: studyDesk,
    enter(s, _from, instant) {
      studyEnter(s, instant ?? false);
    },
    exit(s) {
      studyExit(s);
    },
  },
  aasha: {
    id: 'aasha',
    theme: themeValue('aasha'),
    title: 'AASHA',
    label: label('AASHA', 'TRACK 03 · B2'),
    camera: { wide: AASHA_WIDE, compact: AASHA_COMPACT },
    props: triageDesk,
    enter(s, _from, instant) {
      aashaEnter(s, instant ?? false);
    },
    exit(s) {
      aashaExit(s);
    },
  },
  chromaticity: {
    id: 'chromaticity',
    theme: themeValue('chromaticity'),
    title: 'CHROMATICITY',
    label: label('CHROMATICITY', 'TRACK 03 · B3'),
    camera: { wide: CHROMA_WIDE, compact: CHROMA_COMPACT },
    props: arcade,
    enter(s, _from, instant) {
      chromaEnter(s, instant ?? false);
    },
    exit(s) {
      chromaExit(s);
    },
  },
  greenshift: {
    id: 'greenshift',
    theme: themeValue('greenshift'),
    title: 'GREENSHIFT',
    label: label('GREENSHIFT', 'TRACK 03 · B4'),
    camera: { wide: GREEN_WIDE, compact: GREEN_COMPACT },
    props: town,
    enter(s, _from, instant) {
      gsEnter(s, instant ?? false);
    },
    exit(s) {
      gsExit(s);
    },
  },
  website: {
    id: 'website',
    theme: themeValue('website'),
    title: 'THIS SITE',
    label: label('THIS SITE', 'TRACK 03 · B5'),
    camera: { wide: WEB_WIDE, compact: WEB_COMPACT },
    props: site,
    enter(s, _from, instant) {
      webEnter(s, instant ?? false);
    },
    exit(s) {
      webExit(s);
    },
  },
  about: {
    id: 'about',
    theme: themeValue('about'),
    title: 'ABOUT ME',
    label: label('ABOUT ME', 'TRACK 04 · LINER NOTES'),
    camera: { wide: ABOUT_WIDE, compact: ABOUT_COMPACT },
    props: crate,
    enter(s, _from, instant) {
      aboutEnter(s, instant ?? false);
    },
    exit(s) {
      aboutExit(s);
    },
  },
  contact: {
    id: 'contact',
    theme: themeValue('contact'),
    title: 'SAY HI',
    label: label('SAY HI', 'TRACK 05 · SIDE B'),
    camera: { wide: CONTACT_WIDE, compact: CONTACT_COMPACT },
    props: bside,
    enter(s, _from, instant) {
      contactEnter(s, instant ?? false);
    },
    exit(s) {
      contactExit(s);
    },
  },
};
