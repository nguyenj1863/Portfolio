export const SITE = {
  name: 'John Nguyen',
  title: 'John Nguyen',
  description:
    'Software engineer and Computer Science student at the University of Guelph. I build AI systems, factory software and a desktop pet that quizzes you.',
  url: 'https://nguyenj1863s-projects.vercel.app',
};

/** the page's ground on dark and light stops (--bg in globals.css), for the browser's own bars */
export const GROUND = { dark: '#0b0d0c', light: '#f5f4ef' } as const;

export const SOCIALS = [
  { key: 'email', label: 'Email', href: 'mailto:nguyenj1863@gmail.com' },
  { key: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/in/john-nguyen-a778b420b/' },
  { key: 'github', label: 'GitHub', href: 'https://github.com/nguyenj1863' },
] as const;
