export const SITE = {
  name: 'John Nguyen',
  title: 'John Nguyen',
  description:
    'John Nguyen: Computer Science student at the University of Guelph building AI, computer vision and interactive software. Projects, experience and the music I listen to.',
  url: 'https://nguyenj1863s-projects.vercel.app',
};

export const SOCIALS = [
  { key: 'email', label: 'Email', href: 'mailto:nguyenj1863@gmail.com' },
  { key: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/in/john-nguyen-a778b420b/' },
  { key: 'github', label: 'GitHub', href: 'https://github.com/nguyenj1863' },
] as const;

export const NAV = [
  { href: '/about', label: 'About', ellipse: 9 },
  { href: '/work', label: 'Recent Projects', ellipse: -8 },
  { href: '/misc', label: 'Life Outside of Coding', ellipse: 5 },
] as const;

/** What the character says on each section (matched by path prefix). */
export const MESSAGES: Record<string, string> = {
  '/': "Welcome! Make yourself at home and see what's here :)",
  '/about': 'A little window into who I am and how I’ve grown as a developer.',
  '/work': "Projects I've explored - each one taught me something along the way.",
  '/misc': 'A spot for the non-tech stuff I enjoy and value!',
};

export function messageFor(pathname: string) {
  if (pathname === '/') return MESSAGES['/'];
  const key = Object.keys(MESSAGES).find((k) => k !== '/' && pathname.startsWith(k));
  return key ? MESSAGES[key] : MESSAGES['/'];
}

export function sectionOf(pathname: string) {
  const hit = NAV.find((n) => pathname === n.href || pathname.startsWith(n.href + '/'));
  return hit?.href ?? null;
}
