import type { Metadata } from 'next';
import { Albums, type Album } from '@/components/misc/Albums';
import { NowSpinning } from '@/components/misc/NowSpinning';
import { RecommendForm } from '@/components/misc/RecommendForm';
import { CloudSlot } from '@/components/stage/CloudSlot';
import { SectionHeading } from '@/components/ui/SectionHeading';
import albums from '../../../public/data/albums.json';

export const metadata: Metadata = {
  title: 'Life Outside of Coding',
  description: 'What John Nguyen is listening to right now, his favourite albums, and a place to send him music recommendations.',
};

export default function MiscPage() {
  return (
    <div>
      <SectionHeading as="h1" rotate={5}>
        Life Outside of Coding
      </SectionHeading>

      <div className="misc-top">
        <div className="prose-site max-w-2xl">
          <p>
            Music is a big part of my life outside of code. This page shows what I&rsquo;ve been listening to lately,
            pulled live from my Last.fm scrobbles, and a few albums I keep coming back to.
          </p>
        </div>
        <CloudSlot shape="turntable" label="Point-cloud illustration of a turntable with a record on the platter" />
      </div>

      <section aria-labelledby="listening" className="mt-14">
        <SectionHeading id="listening" rotate={5} size="md">
          Recent Listening
        </SectionHeading>
        <NowSpinning />
      </section>

      <section aria-labelledby="favourites" className="mt-14">
        <SectionHeading id="favourites" rotate={-6} size="md">
          Favourites!
        </SectionHeading>
        <p className="prose-site mb-5 max-w-2xl">
          Since I shared my recents, here are my favourites too, though this list changes often.
        </p>
        <Albums albums={albums as Album[]} />
      </section>

      <section aria-labelledby="recommend" className="mt-14">
        <SectionHeading id="recommend" rotate={4} size="md">
          Recommend Me Something
        </SectionHeading>
        <p className="prose-site mb-5 max-w-2xl">
          If you&rsquo;ve made it this far, feel free to send me a recommendation :) I&rsquo;m not picky and I love
          listening to new things.
        </p>
        <RecommendForm />
      </section>
    </div>
  );
}
