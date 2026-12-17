export const SITE = {
  name: 'John Nguyen',
  title: 'John Nguyen',
  description:
    'John Nguyen: Computer Science student at the University of Guelph building AI systems, interactive software and things that live on your desktop. Experience, projects and the music I listen to.',
  url: 'https://nguyenj1863s-projects.vercel.app',
};

export const SOCIALS = [
  { key: 'email', label: 'Email', href: 'mailto:nguyenj1863@gmail.com' },
  { key: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/in/john-nguyen-a778b420b/' },
  { key: 'github', label: 'GitHub', href: 'https://github.com/nguyenj1863' },
] as const;

/**
 * The record's tracklist: each homepage section is a track. `anchor` is the
 * section id, so /#experience style links work everywhere.
 */
export const TRACKS = [
  { n: '01', anchor: 'intro', label: 'Introduction' },
  { n: '02', anchor: 'experience', label: 'Experience' },
  { n: '03', anchor: 'projects', label: 'Projects' },
  { n: '04', anchor: 'about', label: 'About Me' },
  { n: '05', anchor: 'contact', label: 'Contact' },
] as const;

export type TrackAnchor = (typeof TRACKS)[number]['anchor'];

export const INTRO =
  "Hey, I'm John. I'm a Computer Science student at the University of Guelph building AI systems, interactive software and occasionally things that live on your desktop.";
